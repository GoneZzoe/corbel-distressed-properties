"""Run the properties integration checks against a disposable local PostgreSQL cluster."""

import os
from pathlib import Path
import selectors
import shutil
import subprocess
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[2]
MIGRATION = ROOT / "supabase/migrations/20261209000000_create_properties.sql"
DEADLINE_MIGRATION = ROOT / "supabase/migrations/20261210000000_add_tender_deadline_at.sql"
AUDIT_MIGRATION = ROOT / "supabase/migrations/20261210000100_create_ingestion_audit.sql"
REVIEW_MIGRATION = ROOT / "supabase/migrations/20261210000200_add_property_review_version.sql"
SQL_TESTS = Path(__file__).with_name("properties.sql")


def require(condition, description):
    if not condition:
        raise AssertionError(description)


def read_line(connection):
    with selectors.DefaultSelector() as ready:
        ready.register(connection.stdout, selectors.EVENT_READ)
        require(ready.select(timeout=8), "Timed out waiting for connection A")
    line = connection.stdout.readline().strip()
    require(line, "Connection A exited before returning a row")
    return line


def verify_race(psql, command, commit, env, identity="same-record"):
    outcome = "commit" if commit else "rollback"
    label = f"{identity}-{outcome}"
    slug_a = f"synthetic-race-{label}"
    slug_b = slug_a if identity == "same-record" else f"{slug_a}-b"
    address_a = f"123 {label} Way"
    address_b = f"124 {label} Way" if identity == "source-only" else address_a
    source_id_b = f"{label}-b" if identity == "address-only" else label

    def insert(slug, address, source_id):
        return f"""
            insert into public.properties
              (title, location, slug, price, beds, address, city, state, market_metrics)
            values ('Synthetic race', 'Synthetic location', '{slug}', 120000, 'unknown',
              '{address}', 'Fiction Borough', 'ON',
              '{{"source":"synthetic-race","source_id":"{source_id}"}}')
            on conflict do nothing returning id;
        """
    with subprocess.Popen(
        psql, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1,
    ) as connection_a:
        try:
            connection_a.stdin.write("begin;\nselect pg_backend_pid();\n")
            connection_a.stdin.flush()
            pid_a = int(read_line(connection_a))
            connection_a.stdin.write(f"{insert(slug_a, address_a, label)}\n")
            connection_a.stdin.flush()
            id_a = uuid.UUID(read_line(connection_a))

            # B uses its own backend and commits its statement implicitly.
            with subprocess.Popen(
                [*psql, "-c", f"set application_name = 'corbel-test-{label}'",
                 "-c", insert(slug_b, address_b, source_id_b)],
                env=env, stdout=subprocess.PIPE, text=True,
            ) as connection_b:
                try:
                    end = time.monotonic() + 8
                    while True:
                        blocker = command(f"""
                            select exists (
                              select 1 from pg_stat_activity
                              where application_name = 'corbel-test-{label}'
                                and pid <> {pid_a}
                                and {pid_a} = any(pg_blocking_pids(pid))
                            );
                        """)
                        if blocker == "t":
                            break
                        require(connection_b.poll() is None, "B exited without waiting on A")
                        require(time.monotonic() < end, "B did not wait on A within the timeout")
                        time.sleep(0.02)

                    connection_a.stdin.write(f"{outcome};\n\\q\n")
                    connection_a.stdin.flush()
                    require(connection_a.wait(timeout=8) == 0, f"A failed to {outcome}")
                    output_b, _ = connection_b.communicate(timeout=8)
                    require(connection_b.returncode == 0, f"B failed after A's {outcome}")
                finally:
                    if connection_b.poll() is None:
                        connection_b.kill()

            rows_b = output_b.splitlines()
            if commit:
                require(rows_b == [], "B should return zero rows after A commits")
                final_id = id_a
            else:
                require(len(rows_b) == 1, "B should return one row after A rolls back")
                final_id = uuid.UUID(rows_b[0])
                require(final_id != id_a, "B should insert its own row after A rolls back")

            rows = command(f"select id from public.properties where slug in ('{slug_a}', '{slug_b}');").splitlines()
            require(rows == [str(final_id)], f"Expected exactly one surviving row after A's {outcome}")
            print(f"PASS {identity} race after A {outcome}: A returned one ID, B returned {len(rows_b)}, one row persisted")
        finally:
            if connection_a.poll() is None:
                connection_a.kill()


def main():
    for binary in ("initdb", "pg_ctl", "psql"):
        require(shutil.which(binary), f"Put PostgreSQL's {binary} on PATH")
    require(os.geteuid() != 0, "Run as a non-root user")

    env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
    env["PGOPTIONS"] = "-c statement_timeout=20000 -c idle_in_transaction_session_timeout=25000"

    with tempfile.TemporaryDirectory(prefix="corbel-pg-", dir="/tmp") as temporary:
        directory = Path(temporary)
        data = str(directory / "cluster")
        log = directory / "postgres.log"
        subprocess.run(
            ["initdb", "-D", data, "-A", "trust", "-U", "postgres", "--no-locale", "-E", "UTF8"],
            env=env, check=True, timeout=30, stdout=subprocess.DEVNULL,
        )
        pg_ctl = ["pg_ctl", "-D", data, "-w", "-t", "15"]
        try:
            subprocess.run(
                [*pg_ctl, "-l", str(log), "-o", f"-c listen_addresses= -k {directory}", "start"],
                env=env, check=True, timeout=20, stdout=subprocess.DEVNULL,
            )
            # Inherit only the sanitized PostgreSQL environment for every subprocess.
            psql = ["psql", "-X", "-qAt", "-h", str(directory), "-U", "postgres",
                    "-d", "postgres", "-v", "ON_ERROR_STOP=1"]

            def command(sql):
                return subprocess.run(
                    [*psql, "-c", sql], env=env, check=True, timeout=5, capture_output=True, text=True,
                ).stdout.strip()

            print(command("select version();"), flush=True)
            for sql_file in (MIGRATION, SQL_TESTS, DEADLINE_MIGRATION, REVIEW_MIGRATION):
                subprocess.run([*psql, "-f", str(sql_file)], env=env, check=True, timeout=15)
            require(command("""
                select tender_deadline_at is null from public.properties
                where slug = 'synthetic-identity-base';
            """) == "t", "The deadline migration must preserve existing rows with a NULL deadline")
            # The observer uses the same isolated socket as A and B, but has its own session.
            for commit in (True, False):
                verify_race(psql, command, commit, env)
            for identity in ("source-only", "address-only"):
                verify_race(psql, command, True, env, identity)
            subprocess.run(
                ["node", "--conditions=react-server", "--import", "tsx", "--test",
                 str(Path(__file__).with_name("ingest-one.integration.ts"))],
                cwd=ROOT, env={**env, "CORBEL_TEST_PG_SOCKET": temporary, "TSX_DISABLE_CACHE": "1"},
                check=True, timeout=60,
            )
            command("create database batch_ingest")
            for sql_file in (MIGRATION, DEADLINE_MIGRATION, AUDIT_MIGRATION, REVIEW_MIGRATION):
                subprocess.run(
                    [*psql, "-d", "batch_ingest", "-f", str(sql_file)], env=env, check=True, timeout=15,
                )
            subprocess.run(
                ["node", "--import", "tsx", "--test", str(Path(__file__).with_name("ingest-batch.integration.ts"))],
                cwd=ROOT, env={**env, "CORBEL_TEST_PG_SOCKET": temporary, "TSX_DISABLE_CACHE": "1"},
                check=True, timeout=90,
            )
            command("create database realtor_review")
            for sql_file in (MIGRATION, DEADLINE_MIGRATION, REVIEW_MIGRATION):
                subprocess.run(
                    [*psql, "-d", "realtor_review", "-f", str(sql_file)], env=env, check=True, timeout=15,
                )
            subprocess.run(
                ["node", "--conditions=react-server", "--import", "tsx", "--test",
                 str(Path(__file__).with_name("realtor.integration.ts"))],
                cwd=ROOT, env={**env, "CORBEL_TEST_PG_SOCKET": temporary, "TSX_DISABLE_CACHE": "1"},
                check=True, timeout=90,
            )
        except (subprocess.SubprocessError, AssertionError):
            if log.is_file():
                print(log.read_text(), flush=True)
            raise
        finally:
            if (Path(data) / "postmaster.pid").exists():
                subprocess.run([*pg_ctl, "-m", "fast", "stop"], env=env, check=True, timeout=20,
                               stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
