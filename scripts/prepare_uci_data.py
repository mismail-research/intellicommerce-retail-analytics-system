#!/usr/bin/env python3
"""Prepare UCI Online Retail dataset from data/raw/. No synthetic data."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
SAMPLE = ROOT / "data" / "sample"


def find_source():
    for f in sorted(RAW.iterdir()):
        if f.name.startswith('.') or f.suffix == '.zip':
            continue
        if f.suffix.lower() in ('.csv', '.xlsx') and f.stat().st_size > 10000:
            return f
    return None


def main():
    try:
        import pandas as pd
    except ImportError:
        print("Run: pip install pandas openpyxl")
        sys.exit(1)

    src = find_source()
    if not src:
        print("ERROR: No dataset in data/raw/")
        print("Download UCI Online Retail:")
        print("  https://archive.ics.uci.edu/dataset/352/online+retail")
        print("Save as data/raw/online_retail.csv or Online Retail.xlsx")
        sys.exit(1)

    if src.suffix.lower() == '.xlsx':
        df = pd.read_excel(src)
    else:
        df = pd.read_csv(src)

    out = RAW / "online_retail.csv"
    df.to_csv(out, index=False)
    SAMPLE.mkdir(parents=True, exist_ok=True)
    df.head(15000).to_csv(SAMPLE / "online_retail_sample.csv", index=False)

    print(f"Source: {src.name}")
    print(f"Rows: {len(df):,} | Columns: {list(df.columns)}")
    print(f"Saved: {out}")
    print(f"Sample (15k rows): {SAMPLE / 'online_retail_sample.csv'}")


if __name__ == "__main__":
    main()
