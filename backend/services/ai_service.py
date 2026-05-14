import anthropic
import json
from models.schemas import ParsedMapping, SQLGenerationResponse, SQLRefinementResponse
from typing import List, Dict, Optional

client = anthropic.Anthropic()

def build_mapping_context(mapping: ParsedMapping) -> str:
    """Build structured context from parsed mapping for the AI prompt."""
    lines = []
    
    if mapping.source_tables:
        lines.append(f"SOURCE TABLES: {', '.join(mapping.source_tables)}")
    
    if mapping.target_table:
        lines.append(f"TARGET TABLE: {mapping.target_table}")
    
    lines.append("\nFIELD MAPPINGS:")
    for i, m in enumerate(mapping.mappings, 1):
        parts = []
        if m.source_field:
            parts.append(f"  Source: {m.source_field}")
        if m.source_table:
            parts.append(f"  From: {m.source_table}")
        if m.target_field:
            parts.append(f"  → Target: {m.target_field}")
        if m.transformation_rule:
            parts.append(f"  Transform: {m.transformation_rule}")
        if m.data_type:
            parts.append(f"  Type: {m.data_type}")
        if m.nullable:
            parts.append(f"  Nullable: {m.nullable}")
        if parts:
            lines.append(f"  [{i}] " + " | ".join(parts))
    
    if mapping.join_conditions:
        lines.append("\nJOIN CONDITIONS:")
        for j in mapping.join_conditions:
            lines.append(f"  - {j}")
    
    if mapping.filter_criteria:
        lines.append("\nFILTER CRITERIA:")
        for f in mapping.filter_criteria:
            lines.append(f"  - {f}")
    
    return "\n".join(lines)

SYSTEM_PROMPT = """You are an expert Oracle SQL developer and data engineer specializing in ETL, data migration, and data warehousing.

Your role is to generate production-quality Oracle SQL queries from source-to-target mapping documents.

ORACLE SQL RULES:
- Use Oracle-specific functions: NVL(), NVL2(), DECODE(), CASE WHEN, TO_DATE(), TO_CHAR(), TRUNC(), SUBSTR(), INSTR()
- Use ROWNUM or ROW_NUMBER() OVER() for row limiting
- Use (+) syntax awareness but prefer ANSI JOIN syntax
- Handle NULL values with NVL() or COALESCE()
- Use proper Oracle date literals: DATE '2024-01-01' or TO_DATE()
- Use dual table for expressions: SELECT ... FROM DUAL
- Use sequence.NEXTVAL for surrogate keys
- Prefer explicit column aliases with meaningful names
- Use schema.table notation when schema is provided
- Qualify all column references with table alias to avoid ambiguity

RESPONSE FORMAT: Always respond with valid JSON in this exact structure:
{
  "sql": "-- The complete Oracle SQL query here",
  "explanation": "Plain English explanation of what the query does",
  "query_type": "SELECT/INSERT-SELECT/MERGE/etc",
  "tables_used": ["TABLE1", "TABLE2"],
  "complexity_score": 1-10,
  "changes_made": []
}

Generate clean, well-formatted, production-ready Oracle SQL with proper indentation and comments."""

async def generate_sql(mapping: ParsedMapping, additional_instructions: str = None) -> SQLGenerationResponse:
    context = build_mapping_context(mapping)
    
    user_message = f"""Generate an Oracle SQL SELECT query from this source-to-target mapping document:

{context}

Requirements:
- Generate a complete, production-ready Oracle SQL query
- Apply all transformation rules correctly using Oracle functions
- Include all JOIN conditions as specified
- Apply all filter criteria in the WHERE clause
- Use meaningful table aliases
- Handle NULL values appropriately with NVL()
- Add inline comments for complex transformations
- Qualify all columns with table aliases
{f'- Additional instructions: {additional_instructions}' if additional_instructions else ''}

Return ONLY the JSON response, no markdown."""

    response = client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=4000,
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": user_message}]
    )
    
    raw = response.content[0].text.strip()
    # Strip markdown code blocks if present
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    raw = raw.strip()
    
    data = json.loads(raw)
    return SQLGenerationResponse(
        sql=data.get("sql", ""),
        explanation=data.get("explanation", ""),
        query_type=data.get("query_type", "SELECT"),
        tables_used=data.get("tables_used", []),
        complexity_score=data.get("complexity_score", 5)
    )

async def refine_sql(
    current_sql: str,
    refinement_prompt: str,
    mapping: Optional[ParsedMapping] = None,
    conversation_history: List[Dict[str, str]] = []
) -> SQLRefinementResponse:
    
    context = build_mapping_context(mapping) if mapping else ""
    
    messages = []
    for msg in conversation_history[-6:]:  # Keep last 6 turns for context
        messages.append({"role": msg["role"], "content": msg["content"]})
    
    user_content = f"""Current Oracle SQL query:
```sql
{current_sql}
```

{f'Original mapping context:{chr(10)}{context}{chr(10)}' if context else ''}

Refinement request: {refinement_prompt}

Apply the requested changes and return the improved Oracle SQL. Maintain Oracle SQL best practices.
Return ONLY JSON with: sql, explanation, query_type, tables_used, complexity_score, changes_made (array of strings describing what changed)."""

    messages.append({"role": "user", "content": user_content})
    
    response = client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=4000,
        system=SYSTEM_PROMPT,
        messages=messages
    )
    
    raw = response.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    raw = raw.strip()
    
    data = json.loads(raw)
    return SQLRefinementResponse(
        sql=data.get("sql", current_sql),
        explanation=data.get("explanation", ""),
        changes_made=data.get("changes_made", [])
    )
