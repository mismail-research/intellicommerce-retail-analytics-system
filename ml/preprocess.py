"""CSV preprocessing for retail transaction data."""
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import pandas as pd


def assign_category(desc: str) -> str:
    desc = str(desc).upper()
    if any(x in desc for x in ('BAG', 'BOX', 'CASE', 'TOTE')):
        return 'Bags & Boxes'
    if any(x in desc for x in ('HANGER', 'HOLDER', 'FRAME', 'HOOK', 'CLOCK', 'MIRROR', 'DOORMAT')):
        return 'Homeware'
    if any(x in desc for x in ('LIGHT', 'CANDLE', 'LANTERN', 'LAMP', 'SHADE')):
        return 'Lighting'
    if any(x in desc for x in ('MUG', 'PLATE', 'BOWL', 'CUP', 'TEA', 'KITCHEN', 'BOTTLE', 'SPOON', 'COFFEE')):
        return 'Kitchenware'
    if any(x in desc for x in ('TOY', 'GAME', 'DOLL', 'PUZZLE', 'BALLOON', 'PLAY')):
        return 'Toys & Games'
    if any(x in desc for x in ('HEART', 'STAR', 'FLOWER', 'GIFT', 'CHRISTMAS', 'DECORATION', 'CARD', 'RIBBON')):
        return 'Gifts & Seasonal'
    return 'Other'


def load_and_clean(
    csv_path: str,
    txn_col: Optional[str] = None,
    product_col: Optional[str] = None,
) -> pd.DataFrame:
    df = pd.read_csv(csv_path, encoding="utf-8", low_memory=False)
    df.columns = [c.strip() for c in df.columns]

    # Explicit user column mapping from Upload UI
    if txn_col and txn_col in df.columns:
        df = df.rename(columns={txn_col: "InvoiceNo"})
    if product_col and product_col in df.columns:
        df = df.rename(columns={product_col: "Description"})

    col_map = {}
    for c in df.columns:
        cl = c.lower().replace(" ", "")
        if c in ("InvoiceNo", "Description"):
            continue
        if cl in ("invoice", "invoiceno", "invoicenum", "transactionid", "orderid"):
            col_map[c] = "InvoiceNo"
        elif cl == "stockcode" or cl == "stock":
            col_map[c] = "StockCode"
        elif "description" in cl or cl in ("product", "productname", "item"):
            col_map[c] = "Description"
        elif "quantity" in cl:
            col_map[c] = "Quantity"
        elif "customer" in cl:
            col_map[c] = "CustomerID"
        elif "country" in cl:
            col_map[c] = "Country"
        elif cl in ("price", "unitprice"):
            col_map[c] = "UnitPrice"
        elif "date" in cl or cl == "time":
            col_map[c] = "InvoiceDate"
    df = df.rename(columns=col_map)

    if "InvoiceNo" not in df.columns:
        df["InvoiceNo"] = range(1, len(df) + 1)
    if "Description" not in df.columns and "StockCode" in df.columns:
        df["Description"] = df["StockCode"].astype(str)

    df = df.dropna(subset=["Description"])
    df["Description"] = df["Description"].astype(str).str.strip().str.upper()
    df = df[~df["Description"].str.startswith("POSTAGE")]
    df = df[~df["InvoiceNo"].astype(str).str.startswith("C")]
    if "Quantity" in df.columns:
        # Stock adjustments / returns are recorded with quantity <= 0; they are not purchases
        qty = pd.to_numeric(df["Quantity"], errors="coerce")
        df = df[qty > 0]

    # Heuristic product category assignment
    df["Category"] = df["Description"].apply(assign_category)

    if "CustomerID" in df.columns:
        df = df.dropna(subset=["CustomerID"])

    return df


def build_basket_table(df: pd.DataFrame) -> Tuple[List[List[str]], List[Optional[str]], List[Optional[str]]]:
    """Baskets in chronological order, with each basket's date and customer.

    Items keep their original line order inside the invoice (no alphabetical
    sort, which previously made "first half vs second half" splits meaningless).
    Baskets are ordered by invoice date so evaluation can split train/test by
    time; files without dates keep their original file order.
    """
    work = df[["InvoiceNo", "Description"]].copy()
    work["InvoiceNo"] = work["InvoiceNo"].astype(str)
    work["Description"] = work["Description"].astype(str)
    has_date = "InvoiceDate" in df.columns
    if has_date:
        work["_date"] = pd.to_datetime(df["InvoiceDate"], errors="coerce")
    has_cust = "CustomerID" in df.columns
    if has_cust:
        work["_cust"] = df["CustomerID"].astype(str).str.strip()

    g = work.groupby("InvoiceNo", sort=False)
    table = pd.DataFrame({"items": g["Description"].agg(lambda s: list(dict.fromkeys(s)))})
    table["date"] = g["_date"].min() if has_date else pd.NaT
    table["cust"] = g["_cust"].first() if has_cust else None
    table["pos"] = range(len(table))  # first-appearance order in the file
    table = table[table["items"].map(len) >= 2]
    table = table.sort_values(["date", "pos"], na_position="last", kind="stable")

    dates = [d.isoformat() if pd.notna(d) else None for d in table["date"]]
    custs = [c if isinstance(c, str) and c and c != "nan" else None for c in table["cust"]]
    return table["items"].tolist(), dates, custs


def build_baskets(df: pd.DataFrame) -> List[List[str]]:
    return build_basket_table(df)[0]


def build_user_item_matrix(df: pd.DataFrame) -> Tuple[Dict[int, List[str]], Dict[str, int]]:
    user_items: Dict[int, List[str]] = {}
    if "CustomerID" not in df.columns:
        return user_items, {}

    tmp = df[["CustomerID", "Description"]].dropna()
    # Accept numeric or string customer IDs (map strings to stable ints)
    ids = tmp["CustomerID"].astype(str).str.strip()
    unique = {v: i + 1 for i, v in enumerate(sorted(set(ids)))}
    tmp = tmp.copy()
    tmp["CustomerID"] = ids.map(unique).astype(int)
    tmp["Description"] = tmp["Description"].astype(str).str.upper()
    grouped = tmp.groupby("CustomerID")["Description"].apply(lambda s: list(dict.fromkeys(s.tolist())))
    user_items = {int(k): v for k, v in grouped.items()}

    item_freq: Dict[str, int] = {}
    for items in user_items.values():
        for item in items:
            item_freq[item] = item_freq.get(item, 0) + 1

    return user_items, item_freq


def get_catalog(df: pd.DataFrame) -> List[str]:
    return sorted(df["Description"].astype(str).str.upper().unique().tolist())


def preprocess(
    csv_path: str,
    txn_col: Optional[str] = None,
    product_col: Optional[str] = None,
) -> Dict:
    path = Path(csv_path)
    df = load_and_clean(str(path), txn_col=txn_col, product_col=product_col)
    baskets, basket_dates, basket_customers = build_basket_table(df)
    user_items, item_freq = build_user_item_matrix(df)
    catalog = get_catalog(df)

    return {
        "dataframe": df,
        "baskets": baskets,
        "basket_dates": basket_dates,
        "basket_customers": basket_customers,
        "user_items": user_items,
        "item_freq": item_freq,
        "catalog": catalog,
        "total_transactions": len(baskets),
        "total_products": len(catalog),
        "total_rows": len(df),
        "csv_path": str(path),
        "txn_col": txn_col,
        "product_col": product_col,
    }
