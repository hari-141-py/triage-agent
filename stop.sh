#!/usr/bin/env bash
cd ~/devops-project/triage-agent
docker compose stop triage-api
docker stop jenkins sonarqube sonar-db
echo "All stopped."
