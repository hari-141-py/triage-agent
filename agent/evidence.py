"""Collect the evidence for one Jenkins build: stages, trimmed log, commit diff.

This is the first node of the future LangGraph flow ("collect context").
Every call is read-only.
"""
import requests

from agent.github import fetch_commit
from agent.jenkins import JenkinsClient
from agent.logtrim import trim_log

BAD_STATUSES = ("FAILED", "ABORTED", "UNSTABLE")


def mark_skipped(stages: list[dict]) -> list[dict]:
    """Jenkins reports every stage after the failing one as FAILED too.

    Only the FIRST failed stage is real, so later ones are shown as SKIPPED.
    """
    seen_failure = False
    result = []
    for stage in stages:
        if stage["status"] in BAD_STATUSES:
            if seen_failure:
                result.append({**stage, "status": "SKIPPED"})
                continue
            seen_failure = True
        result.append(stage)
    return result


def collect_build_evidence(
    client: JenkinsClient, job: str, repo: str, number: int
) -> dict:
    info = client.build_info(job, number)
    stages = client.stages(job, number)
    failed_stage = next(
        (s["name"] for s in stages if s["status"] in BAD_STATUSES), None
    )
    trimmed = trim_log(client.console_text(job, number))

    commit = None
    commit_error = None
    if info.get("commit_sha"):
        try:
            commit = fetch_commit(repo, info["commit_sha"])
        except requests.RequestException as error:
            commit_error = (
                f"Could not load the commit from GitHub ({error.__class__.__name__})"
            )

    return {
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
        "commit": commit,
        "commit_error": commit_error,
    }


def _cap(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    return text[:limit] + "\n[truncated]"


def evidence_text(
    evidence: dict, max_patch_chars: int = 2500, max_key_chars: int = 2500
) -> str:
    """Turn the evidence into a short text block a small model can read."""
    stages = mark_skipped(evidence["stages"])
    lines = [
        f"Job: {evidence['job']}",
        f"Build: #{evidence['number']}",
        f"Result: {evidence['result'] or 'RUNNING'}",
        f"Failed stage: {evidence['failed_stage'] or 'none'}",
        "Stages: " + ", ".join(f"{s['name']}={s['status']}" for s in stages),
    ]

    commit = evidence.get("commit")
    if commit:
        lines.append(f"Commit {commit['sha'][:7]} by {commit['author']}: {commit['message']}")
        lines.append("Changed files:")
        budget = max_patch_chars
        for file in commit["files"]:
            header = f"- {file['filename']} (+{file['additions']} -{file['deletions']})"
            lines.append(header)
            patch = _cap(file["patch"], max(budget, 0))
            budget -= len(patch)
            if patch:
                lines.append(patch)
    elif evidence.get("commit_error"):
        lines.append(f"Commit details unavailable: {evidence['commit_error']}")

    key_lines = evidence["log"]["key_lines"]
    if key_lines:
        lines.append("Key log lines:")
        lines.append(_cap("\n".join(key_lines), max_key_chars))

    return "\n".join(lines)