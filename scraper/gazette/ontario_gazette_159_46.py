"""Offline reader for Ontario Gazette, Volume 159, Issue 46.
Requires Python 3.10+ and pypdf 6.9.2.

python scraper/gazette/ontario_gazette_159_46.py input.pdf --dry-run
python scraper/gazette/ontario_gazette_159_46.py input.pdf --out new-folder
"""
import argparse
import csv
import json
import re
from pathlib import Path
from pypdf import PdfReader


def extract(path):
    rows = []
    for page, sheet in enumerate(PdfReader(path).pages, 1):
        raw = sheet.extract_text() or ""
        if "Minimum Tender Amount:" not in raw:
            continue
        if page not in (10, 11, 12):
            raise ValueError("Unexpected issue or layout")
        blocks = re.split(r"(?m)^\s*(\d+)\.\s+(?=Roll No\.|\(No Municipal Address\)|\d+ Highway 41)", raw)
        if len(blocks[1::2]) != raw.count("Minimum Tender Amount:"):
            raise ValueError("Item and price counts differ")
        for item, block in zip(blocks[1::2], blocks[2::2]):
            s = " ".join(block.split())
            price = re.search(r"Minimum Tender Amount:\s*\$([\d,]+\.\d{2})", s)[1].replace(",", "")
            roll = re.search(r"Roll No\.\s*([\d ]+),", s)[1].strip()
            if page != 12:
                ref = re.search(r"File\s+(NKNK\d+-\d+)", s)[1]
                loc = re.search(r"Roll No\.[\d ]+,\s*(.*?),\s*PIN\b", s)[1]
                parts = [v.strip() for v in loc.split(",")]
                locality = parts[-1]
                address = parts[0] if len(parts) == 2 and parts[0][0].isdigit() else None
            else:
                ref = None
                parts = [v.strip() for v in s.split(";")[0].split(",")]
                locality = parts[-3]
                address = parts[0] if parts[0] and parts[0][0].isdigit() else None
            rows.append(dict(
                issue="Ontario Gazette 159(46)",
                issue_date="2026-11-14",
                pdf_page=page,
                printed_page=3146 + page,
                municipality="Norfolk County" if page != 12 else "Addington Highlands",
                item=int(item),
                file_reference=ref,
                roll_number=roll,
                address=address,
                locality=locality,
                signal="tax_sale",
                minimum_tender_cad=price,
                delinquent_tax_balance_cad=None,
                tender_deadline_local=("2026-12-09" if page != 12 else "2026-12-10")
                + " 15:00 America/Toronto",
                manual_result="",
                discrepancy="",
            ))
    if len(rows) != 21 or len({(r["municipality"], r["item"]) for r in rows}) != 21:
        raise ValueError("Unexpected issue or duplicate items")
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--out", type=Path)
    args = parser.parse_args()
    rows = extract(args.pdf)
    print(dict(
        records=len(rows),
        street_address_present=sum(bool(row["address"]) for row in rows),
        missing_address=sum(not row["address"] for row in rows),
        minimum_tender_present=sum(bool(row["minimum_tender_cad"]) for row in rows),
        missing_price=sum(not row["minimum_tender_cad"] for row in rows),
    ))
    if args.out:
        args.out.mkdir(parents=True, exist_ok=False)
        (args.out / "gazette159_46.json").write_text(json.dumps(rows, indent=2), encoding="utf-8")
        with (args.out / "gazette159_46_review.csv").open(
            "w", encoding="utf-8-sig", newline=""
        ) as output:
            writer = csv.DictWriter(output, fieldnames=rows[0])
            writer.writeheader()
            writer.writerows(rows)
