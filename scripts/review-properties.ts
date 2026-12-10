import { Pool } from "pg";
import { z } from "zod";
import { approvePendingProperty, listPendingProperties, viewPendingProperty } from "../src/server/property-review";

const args = z.union([
  z.tuple([z.literal("list")]),
  z.tuple([z.literal("view"), z.uuid()]),
  z.tuple([z.literal("approve"), z.uuid(), z.uuid()]),
]);

async function main() {
  const command = args.safeParse(process.argv.slice(2));
  if (!command.success) {
    console.error("Usage: pnpm review:properties list | view <id> | approve <id> <review_version>");
    process.exitCode = 1;
    return;
  }

  const connectionString = process.env.APPROVAL_DATABASE_URL;
  if (!connectionString) {
    console.error("Set APPROVAL_DATABASE_URL to the local review database.");
    process.exitCode = 1;
    return;
  }

  const db = new Pool({ connectionString, connectionTimeoutMillis: 5_000, statement_timeout: 10_000 });
  try {
    switch (command.data[0]) {
      case "list":
        console.log(JSON.stringify(await listPendingProperties(db), null, 2));
        return;
      case "view": {
        const property = await viewPendingProperty(db, command.data[1]);
        if (property) {
          console.log(JSON.stringify(property, null, 2));
          return;
        }
        console.error("This property is no longer pending or does not exist.");
        break;
      }
      case "approve":
        if (await approvePendingProperty(db, command.data[1], command.data[2])) {
          console.log("Property approved.");
          return;
        }
        console.error("This property changed or is no longer pending. Review the pending list and view it again before approving.");
    }
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

main().catch(() => {
  console.error("The local property review command failed.");
  process.exitCode = 1;
});
