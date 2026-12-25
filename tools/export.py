#!/usr/bin/env python3
"""Read the fixed game workbook or local Google Sheets CSV exports. Python 3 standard library."""
import argparse
import csv
import datetime as dt
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = json.loads((ROOT / "data/schema.json").read_text())
NUMERIC = re.compile(r"^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?$")


def api_rows(entries, mode, token):
    params = [("ranges", "'%s'!%s" % pair) for pair in entries] + [("valueRenderOption", mode)]
    endpoint = "https://sheets.googleapis.com/v4/spreadsheets/%s/values:batchGet?" % SCHEMA["spreadsheetId"]
    req = urllib.request.Request(endpoint + urllib.parse.urlencode(params), headers={"Authorization": "Bearer " + token})
    with urllib.request.urlopen(req, timeout=60) as response:
        payload = json.load(response)
    if payload.get("spreadsheetId") != SCHEMA["spreadsheetId"] or len(payload.get("valueRanges", [])) != len(entries):
        raise ValueError("Неполный ответ Google Sheets")
    return [r["values"] for r in payload["valueRanges"]]


def convert(cell, numeric=True):
    cell = cell.strip()
    if not cell:
        return None
    if cell.upper() in ("TRUE", "ИСТИНА"):
        return True
    if cell.upper() in ("FALSE", "ЛОЖЬ"):
        return False
    if not numeric:
        return cell
    # Calculator Dragon formats Q3 with a literal suffix; its stored value is
    # already percentage points. Percentages in other cells represent ratios.
    raw = re.sub(r"\s*(?:п\.\s*п\.|p\.\s*p\.)$", "", cell, flags=re.IGNORECASE)
    raw = raw.rstrip("%").replace("\u00a0", "").replace("\u202f", "").replace(" ", "")
    if NUMERIC.fullmatch(raw):
        n = float(raw.replace(",", "."))
        if cell.endswith("%"):
            n /= 100
        return int(n) if n.is_integer() else n
    return cell


def read_csv(folder, name, columns):
    with (folder / (name + ".csv")).open(encoding="utf-8-sig", newline="") as src:
        sample = src.read(8192)
        src.seek(0)
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        rows = list(csv.reader(src, dialect))
    if name == 'Fire_Reserve':
        rows = [r[18:22] for r in rows[:8]]
        columns = 4
    out = []
    if name in ("Range_Models", "database_dropoff"):
        rows=rows[1:]
    for i, row in enumerate(rows):
        if i == 0 and name in SCHEMA["headers"] and name != "database_dropoff":
            out.append(row[:columns])
        else:
            out.append([convert(value) for value in row[:columns]])
    while out and not any(x is not None and x != "" for x in out[-1]):
        out.pop()
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--api", action="store_true", help="read GOOGLE_SHEETS_ACCESS_TOKEN from environment")
    source.add_argument("--csv", type=Path, help="directory containing the CSV files listed in data/schema.json")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    catalogs = list(SCHEMA["ranges"].items())
    refs = list(SCHEMA["references"].items())
    s = dict(schema=1, version=SCHEMA["dataVersion"], spreadsheetId=SCHEMA["spreadsheetId"],
             exportedAt=dt.datetime.now(dt.timezone.utc).isoformat(), sheets={}, references={})
    if args.api:
        token = os.environ.get("GOOGLE_SHEETS_ACCESS_TOKEN")
        if not token:
            parser.error("Укажите GOOGLE_SHEETS_ACCESS_TOKEN только в локальном окружении.")
        values = api_rows(catalogs + refs, "UNFORMATTED_VALUE", token)
        formulas = api_rows([(k, "A1:K2" if k == "Laser_Engine" else v) for k,v in refs], "FORMULA", token)
    else:
        def col_count(r):
            if re.fullmatch(r"\d+:\d+", r):
                return None  # Whole rows preserve all distance columns, including new ones.
            letters = re.search(r":([A-Z]+)", r)[1]
            n = 0
            for letter in letters:
                n = n * 26 + ord(letter) - 64
            return n
        values = [read_csv(args.csv, name, col_count(r)) for name,r in catalogs+refs]
        for j,(name,r) in enumerate(refs, len(catalogs)):
            last_row = re.search(r"(\d+)$", r)
            if last_row:
                values[j] = values[j][:int(last_row[1])]
        formulas = [[] for _ in refs]
        s["exportMode"] = "csv"
        s["referenceNote"] = "Экспорт CSV содержит отображённые значения. Оригинальные формулы доступны по ссылкам на ячейки."
    for (name,_),rows in zip(catalogs,values):
        s["sheets"][name] = dict(gid=SCHEMA["gids"][name],rows=rows)
    for (name,_),rows,formula in zip(refs,values[len(catalogs):],formulas):
        s["references"][name] = dict(gid=SCHEMA["gids"][name],values=rows,formulas=formula)
    args.output.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.NamedTemporaryFile(mode="w",encoding="utf8",dir=args.output.parent,delete=False) as tmp:
        json.dump(s,tmp,ensure_ascii=False,separators=(",",":"),allow_nan=False)
        tmp.write("\n")
    stage=Path(tmp.name)
    try:
        subprocess.run(["node",str(ROOT/"tools/validate.cjs"),str(stage)],check=True)
        stage.replace(args.output)
    finally:
        stage.unlink(missing_ok=True)
    print(args.output)

if __name__=="__main__":
    main()
