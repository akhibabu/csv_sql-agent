from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routers import upload, sql_generation, refinement
import os

app = FastAPI(
    title="Oracle SQL Generation Agent API",
    description="Enterprise-grade AI-powered Oracle SQL generation from mapping documents",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(upload.router, prefix="/api", tags=["Upload"])
app.include_router(sql_generation.router, prefix="/api", tags=["SQL Generation"])
app.include_router(refinement.router, prefix="/api", tags=["Refinement"])

os.makedirs("uploads", exist_ok=True)
os.makedirs("generated_sql", exist_ok=True)

@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "Oracle SQL Generation Agent"}
