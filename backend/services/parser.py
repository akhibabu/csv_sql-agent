import pandas as pd
import io
from typing import Dict, Any, List
from models.schemas import ParsedMapping, MappingRow

COLUMN_ALIASES = {
    "target_field": ["target field", "target column", "target", "destination field", "dest field", "target_field", "targetfield", "tgt_field", "tgt field"],
    "source_field": ["source field", "source column", "source", "src field", "source_field", "sourcefield", "src_field", "source expression"],
    "source_table": ["source table", "src table", "source_table", "sourcetable", "src_table", "table name", "table", "from table"],
    "transformation_rule": ["transformation", "transformation rule", "transform", "rule", "business rule", "logic", "expression", "formula", "transformation_rule"],
    "join_condition": ["join", "join condition", "join_condition", "join criteria", "joincondition", "relationship"],
    "filter_criteria": ["filter", "filter criteria", "filter_criteria", "where clause", "condition", "filtercriteria", "where condition"],
    "data_type": ["data type", "datatype", "type", "data_type", "dtype"],
    "nullable": ["nullable", "null", "null allowed", "is nullable", "mandatory", "required"],
    "notes": ["notes", "comments", "remarks", "description", "note"],
}

def normalize_columns(df: pd.DataFrame) -> Dict[str, str]:
    """Map actual column names to our standard field names."""
    col_map = {}
    for col in df.columns:
        col_lower = col.lower().strip()
        for std_name, aliases in COLUMN_ALIASES.items():
            if col_lower in aliases or col_lower == std_name:
                col_map[col] = std_name
                break
    return col_map

def extract_unique_tables(mappings: List[MappingRow], raw_data: List[Dict]) -> List[str]:
    tables = set()
    for row in mappings:
        if row.source_table:
            for t in row.source_table.replace(",", " ").replace(";", " ").split():
                clean = t.strip().upper()
                if clean and len(clean) > 1:
                    tables.add(clean)
    # Also scan raw data for table references
    for row in raw_data:
        for val in row.values():
            if isinstance(val, str) and ("." in val or val.isupper()):
                parts = val.split(".")
                if len(parts) >= 2 and parts[0].replace("_","").isalpha():
                    tables.add(parts[0].upper().strip())
    return sorted(list(tables))

def extract_joins(mappings: List[MappingRow]) -> List[str]:
    joins = []
    seen = set()
    for row in mappings:
        if row.join_condition and row.join_condition.strip():
            j = row.join_condition.strip()
            if j.lower() not in seen:
                seen.add(j.lower())
                joins.append(j)
    return joins

def extract_filters(mappings: List[MappingRow]) -> List[str]:
    filters = []
    seen = set()
    for row in mappings:
        if row.filter_criteria and row.filter_criteria.strip():
            f = row.filter_criteria.strip()
            if f.lower() not in seen:
                seen.add(f.lower())
                filters.append(f)
    return filters

def parse_dataframe(df: pd.DataFrame) -> ParsedMapping:
    df = df.dropna(how="all").reset_index(drop=True)
    df.columns = [str(c).strip() for c in df.columns]
    
    col_map = normalize_columns(df)
    raw_data = df.to_dict(orient="records")
    
    mappings = []
    for _, row in df.iterrows():
        mapped = {}
        for orig_col, std_name in col_map.items():
            val = row.get(orig_col)
            if pd.notna(val) and str(val).strip() not in ("", "nan", "None"):
                mapped[std_name] = str(val).strip()
        if any(mapped.values()):
            mappings.append(MappingRow(**mapped))

    source_tables = extract_unique_tables(mappings, raw_data)
    joins = extract_joins(mappings)
    filters = extract_filters(mappings)
    
    # Try to detect target table from data
    target_table = None
    for col in df.columns:
        if "target table" in col.lower() or "destination table" in col.lower():
            vals = df[col].dropna().unique()
            if len(vals) > 0:
                target_table = str(vals[0]).strip().upper()
                break

    return ParsedMapping(
        source_tables=source_tables,
        target_table=target_table,
        mappings=mappings,
        join_conditions=joins,
        filter_criteria=filters,
        raw_data=[{k: str(v) for k, v in r.items() if pd.notna(v)} for r in raw_data],
        column_names=list(df.columns)
    )

async def parse_excel(file_bytes: bytes, sheet_name: str = None) -> ParsedMapping:
    xls = pd.ExcelFile(io.BytesIO(file_bytes))
    sheet = sheet_name or xls.sheet_names[0]
    df = pd.read_excel(io.BytesIO(file_bytes), sheet_name=sheet)
    return parse_dataframe(df)

async def parse_csv(file_bytes: bytes) -> ParsedMapping:
    try:
        df = pd.read_csv(io.BytesIO(file_bytes))
    except Exception:
        df = pd.read_csv(io.BytesIO(file_bytes), encoding="latin-1")
    return parse_dataframe(df)
