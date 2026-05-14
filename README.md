# Oracle SQL Generation Agent

> Enterprise-grade AI platform for generating Oracle SQL from source-to-target ETL mapping documents.

## Folder Structure

```
oracle-sql-agent/
├── frontend/
│   ├── public/index.html        # HTML shell with CSS vars + Tabler icons
│   ├── src/
│   │   ├── App.jsx              # Full React app
│   │   └── index.js             # Entry point
│   ├── .env                     # API URL config
│   ├── package.json
│   └── Dockerfile
├── backend/
│   ├── main.py                  # FastAPI entry point
│   ├── requirements.txt
│   ├── Dockerfile
│   ├── models/schemas.py        # Pydantic models
│   ├── routers/
│   │   ├── upload.py            # POST /api/upload
│   │   ├── sql_generation.py    # POST /api/generate-sql
│   │   └── refinement.py        # POST /api/refine-query
│   └── services/
│       ├── parser.py            # Excel/CSV parsing
│       └── ai_service.py        # Claude AI integration
├── uploads/                     # Uploaded files (auto-created)
├── generated_sql/               # Saved SQL (auto-created)
├── sample_etl_mapping.csv       # Sample mapping file
└── docker-compose.yml
```

## Quick Start

### Docker (one command)
```bash
export ANTHROPIC_API_KEY=sk-ant-...
docker-compose up --build
# Frontend → http://localhost:3000
# Backend  → http://localhost:8000/docs
```

### Local Dev
```bash
# Backend
cd backend && pip install -r requirements.txt
export ANTHROPIC_API_KEY=sk-ant-...
uvicorn main:app --reload --port 8000

# Frontend (new terminal)
cd frontend && npm install && npm start
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /health | Health check |
| POST | /api/upload | Upload Excel/CSV mapping |
| POST | /api/generate-sql | Generate Oracle SQL |
| POST | /api/refine-query | Refine SQL via chat |

## Recognized Column Headers (auto-detected, case-insensitive)

- Target Field / Target Column / Destination Field
- Source Field / Source Column / Source Expression
- Source Table / Src Table / From Table
- Transformation Rule / Transform / Business Rule / Formula
- Join Condition / Join / Relationship
- Filter Criteria / Where Clause / Condition
- Data Type / Datatype
- Nullable / Null Allowed / Mandatory
- Notes / Comments / Remarks

## Oracle SQL Features Generated

NVL/NVL2, CASE WHEN, TO_DATE/TO_CHAR, TRUNC, SUBSTR/INSTR,
SUM/COUNT/AVG, GROUP BY/HAVING, SYSDATE, ADD_MONTHS, DECODE,
INNER/LEFT/RIGHT JOINs, inline comments, explicit aliases.
