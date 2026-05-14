from fastapi import APIRouter, UploadFile, File, HTTPException, Form
from services.parser import parse_excel, parse_csv
from models.schemas import ParsedMapping
import os

router = APIRouter()

ALLOWED_EXTENSIONS = {".xlsx", ".xls", ".csv"}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB

@router.post("/upload", response_model=ParsedMapping)
async def upload_mapping_file(
    file: UploadFile = File(...),
    sheet_name: str = Form(None)
):
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
        )
    
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File size exceeds 10MB limit")
    
    # Save upload
    upload_path = f"uploads/{file.filename}"
    with open(upload_path, "wb") as f:
        f.write(contents)
    
    try:
        if ext in (".xlsx", ".xls"):
            mapping = await parse_excel(contents, sheet_name)
        else:
            mapping = await parse_csv(contents)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Failed to parse file: {str(e)}")
    
    if not mapping.mappings:
        raise HTTPException(
            status_code=422,
            detail="No valid mapping rows found. Ensure the file has recognized column headers."
        )
    
    return mapping
