from fastapi import APIRouter, HTTPException
from models.schemas import SQLRefinementRequest, SQLRefinementResponse
from services.ai_service import refine_sql

router = APIRouter()

@router.post("/refine-query", response_model=SQLRefinementResponse)
async def refine_query_endpoint(request: SQLRefinementRequest):
    if not request.current_sql or not request.current_sql.strip():
        raise HTTPException(status_code=400, detail="current_sql is required")
    if not request.refinement_prompt or not request.refinement_prompt.strip():
        raise HTTPException(status_code=400, detail="refinement_prompt is required")
    
    try:
        result = await refine_sql(
            current_sql=request.current_sql,
            refinement_prompt=request.refinement_prompt,
            mapping=request.mapping,
            conversation_history=request.conversation_history or []
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Query refinement failed: {str(e)}")
