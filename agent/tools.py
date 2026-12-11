"""Read-only LangChain tools. Graph code picks them, not the small model."""
import os
import re

import requests
from langchain_core.tools import tool


@tool
def jenkins_log_tail(key_lines: list[str]) -> str:
    """Last important lines of the trimmed Jenkins console log."""
    return "\n".join(key_lines[-25:])


@tool
def git_diff(files: list[dict]) -> str:
    """Patch text of the files changed by the commit."""
    return "\n".join(f"--- {f['filename']}\n{f.get('patch', '')}" for f in files)[:2500]


@tool
def changed_files(files: list[dict]) -> str:
    """Names of the changed files."""
    return ", ".join(f["filename"] for f in files) or "none"


@tool
def test_output_parser(key_lines: list[str]) -> str:
    """Extract failing tests and assertions from the log."""
    pat = re.compile(r"FAIL|Error|assert|expected|Tests? failed", re.I)
    return "\n".join(line for line in key_lines if pat.search(line))[:1500]


@tool
def log_search(key_lines: list[str]) -> str:
    """Search the log for error signals."""
    pat = re.compile(r"error|fatal|denied|refused|timeout|no space|not found", re.I)
    return "\n".join(line for line in key_lines if pat.search(line))[:1500]


@tool
def sonar_issues() -> str:
    """Quality gate status and open issues from the SonarQube API."""
    url, key = os.environ.get("SONAR_URL"), os.environ.get("SONAR_PROJECT_KEY")
    if not url or not key:
        return "SonarQube is not configured"
    auth = (os.environ.get("SONAR_TOKEN", ""), "")
    try:
        gate = requests.get(f"{url}/api/qualitygates/project_status", params={"projectKey": key}, auth=auth, timeout=10)
        gate.raise_for_status()
        issues = requests.get(f"{url}/api/issues/search", params={"componentKeys": key, "resolved": "false", "ps": 10}, auth=auth, timeout=10)
        issues.raise_for_status()
    except requests.RequestException as e:
        return f"SonarQube unavailable ({e.__class__.__name__})"
    bad = [c for c in gate.json()["projectStatus"].get("conditions", []) if c.get("status") == "ERROR"]
    lines = [f"gate condition failed: {c['metricKey']}={c.get('actualValue')}" for c in bad]
    lines += [f"{i['component']}:{i.get('line', '?')} {i['message']}" for i in issues.json().get("issues", [])]
    return "\n".join(lines)[:1500] or "no open issues"


@tool
def dockerfile(repo: str, sha: str) -> str:
    """The repository Dockerfile at the failing commit."""
    headers = {"Accept": "application/vnd.github.raw+json"}
    if os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {os.environ['GITHUB_TOKEN']}"
    try:
        r = requests.get(f"https://api.github.com/repos/{repo}/contents/Dockerfile", params={"ref": sha}, headers=headers, timeout=10)
        r.raise_for_status()
        return r.text[:1500]
    except requests.RequestException:
        return "Dockerfile not available"
