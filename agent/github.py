"""Read-only access to commit details on GitHub (public repository, no token needed)."""
from functools import lru_cache

import requests

MAX_FILES = 10
MAX_PATCH_CHARS = 3000


@lru_cache(maxsize=64)
def fetch_commit(repo: str, sha: str) -> dict:
    """Return the commit message, author and per-file diffs. Cached per commit."""
    response = requests.get(
        f"https://api.github.com/repos/{repo}/commits/{sha}",
        headers={
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        },
        timeout=10,
    )
    response.raise_for_status()
    data = response.json()

    files = []
    for item in data.get("files", [])[:MAX_FILES]:
        files.append(
            {
                "filename": item.get("filename"),
                "status": item.get("status"),
                "additions": item.get("additions"),
                "deletions": item.get("deletions"),
                "patch": (item.get("patch") or "")[:MAX_PATCH_CHARS],
            }
        )

    commit = data.get("commit", {})
    author = commit.get("author", {})
    return {
        "sha": data.get("sha"),
        "message": (commit.get("message") or "").strip(),
        "author": author.get("name"),
        "date": author.get("date"),
        "html_url": data.get("html_url"),
        "files": files,
    }
