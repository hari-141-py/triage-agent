"""HTTP API for the triage dashboard. Read-only: it only ever reads from Jenkins."""
import requests
from flask import Flask, jsonify, request

from agent.config import load_settings
from agent.jenkins import JenkinsClient
from agent.logtrim import trim_log

FAILED_STATUSES = ("FAILED", "ABORTED", "UNSTABLE")


def create_app() -> Flask:
    app = Flask(__name__)
    settings = load_settings()
    client = JenkinsClient(
        settings.jenkins_url, settings.jenkins_user, settings.jenkins_token
    )
    job = settings.jenkins_job

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok"})

    @app.get("/api/builds")
    def builds():
        limit = request.args.get("limit", default=15, type=int)
        limit = min(max(limit, 1), 50)
        return jsonify({"job": job, "builds": client.list_builds(job, limit)})

    @app.get("/api/builds/<int:number>")
    def build_detail(number: int):
        info = client.build_info(job, number)
        stages = client.stages(job, number)
        # Jenkins marks every stage after the failing one as FAILED too,
        # so the real failing stage is always the FIRST one with a bad status.
        failed_stage = next(
            (s["name"] for s in stages if s["status"] in FAILED_STATUSES), None
        )
        trimmed = trim_log(client.console_text(job, number))
        return jsonify(
            {
                "job": job,
                "number": number,
                "result": info.get("result"),
                "building": info.get("building"),
                "timestamp": info.get("timestamp"),
                "duration": info.get("duration"),
                "commit_sha": info.get("commit_sha"),
                "url": info.get("url"),
                "stages": stages,
                "failed_stage": failed_stage,
                "log": trimmed,
            }
        )

    @app.errorhandler(requests.HTTPError)
    def jenkins_http_error(error):
        status = error.response.status_code
        message = f"Jenkins returned HTTP {status}"
        return jsonify({"error": message}), (404 if status == 404 else 502)

    @app.errorhandler(requests.ConnectionError)
    def jenkins_unreachable(_error):
        return jsonify({"error": "Cannot reach Jenkins"}), 502

    return app
