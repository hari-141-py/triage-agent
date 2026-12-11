"""Read-only Jenkins client.

Only GET requests are possible through this class, on purpose: the triage agent
may read builds, stages and logs, but it can never start, stop or change anything.
"""
import requests


class JenkinsClient:
    def __init__(self, base_url: str, user: str, token: str, timeout: int = 20):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.session = requests.Session()
        self.session.auth = (user, token)

    def _get(self, path: str, params: dict | None = None) -> requests.Response:
        response = self.session.get(
            f"{self.base_url}{path}", params=params, timeout=self.timeout
        )
        response.raise_for_status()
        return response

    def list_builds(self, job: str, limit: int = 10) -> list[dict]:
        tree = f"builds[number,result,building,timestamp,duration]{{0,{limit}}}"
        data = self._get(f"/job/{job}/api/json", {"tree": tree}).json()
        return data.get("builds", [])

    def latest_failed_build(self, job: str) -> int | None:
        for build in self.list_builds(job, limit=25):
            if build.get("result") == "FAILURE":
                return build["number"]
        return None

    def build_info(self, job: str, number: int) -> dict:
        tree = (
            "number,result,building,timestamp,duration,url,"
            "actions[lastBuiltRevision[SHA1,branch[name]]]"
        )
        data = self._get(f"/job/{job}/{number}/api/json", {"tree": tree}).json()
        data["commit_sha"] = None
        for action in data.get("actions", []):
            revision = action.get("lastBuiltRevision")
            if revision:
                data["commit_sha"] = revision.get("SHA1")
                break
        return data

    def stages(self, job: str, number: int) -> list[dict]:
        data = self._get(f"/job/{job}/{number}/wfapi/describe").json()
        return [
            {"name": s.get("name"), "status": s.get("status"), "ms": s.get("durationMillis")}
            for s in data.get("stages", [])
        ]

    def failed_stage(self, job: str, number: int) -> str | None:
        for stage in self.stages(job, number):
            if stage["status"] in ("FAILED", "ABORTED", "UNSTABLE"):
                return stage["name"]
        return None

    def console_text(self, job: str, number: int) -> str:
        return self._get(f"/job/{job}/{number}/consoleText").text
