#!/usr/bin/env bash
set -e
cd ~/devops-project/triage-agent

echo "Starting CI tools..."
docker start sonar-db
sleep 5
docker start sonarqube jenkins

echo "Starting API..."
docker compose up -d triage-api

echo "Waiting for API on :8000..."
for i in $(seq 1 20); do
  curl -sf localhost:8000/api/health >/dev/null && break
  sleep 1
done
curl -sf localhost:8000/api/health >/dev/null \
  && echo "API is up" \
  || { echo "API did not come up. Check: docker logs --tail 40 triage-api"; exit 1; }

echo "Starting dashboard at http://localhost:5173 (Ctrl+C stops the dashboard only)"
API_URL=http://localhost:8000 npm run dev
