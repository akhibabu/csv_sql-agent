#!/bin/bash
cd "$(dirname "$0")/backend"
echo "Starting Oracle SQL Agent backend..."
echo "API available at: http://localhost:8000"
echo "API docs at: http://localhost:8000/docs"
uvicorn main:app --reload --host 0.0.0.0 --port 8000
