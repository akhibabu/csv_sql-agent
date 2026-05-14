from pydantic import BaseModel
from typing import Optional, List, Dict, Any

class MappingRow(BaseModel):
    target_field: Optional[str] = None
    source_field: Optional[str] = None
    source_table: Optional[str] = None
    transformation_rule: Optional[str] = None
    join_condition: Optional[str] = None
    filter_criteria: Optional[str] = None
    data_type: Optional[str] = None
    nullable: Optional[str] = None
    notes: Optional[str] = None

class ParsedMapping(BaseModel):
    source_tables: List[str]
    target_table: Optional[str]
    mappings: List[MappingRow]
    join_conditions: List[str]
    filter_criteria: List[str]
    raw_data: List[Dict[str, Any]]
    column_names: List[str]

class SQLGenerationRequest(BaseModel):
    mapping: ParsedMapping
    additional_instructions: Optional[str] = None

class SQLRefinementRequest(BaseModel):
    current_sql: str
    mapping: Optional[ParsedMapping] = None
    refinement_prompt: str
    conversation_history: Optional[List[Dict[str, str]]] = []

class SQLGenerationResponse(BaseModel):
    sql: str
    explanation: str
    query_type: str
    tables_used: List[str]
    complexity_score: int

class SQLRefinementResponse(BaseModel):
    sql: str
    explanation: str
    changes_made: List[str]
