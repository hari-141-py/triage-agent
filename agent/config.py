import os
from dataclasses import dataclass


def _required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


@dataclass(frozen=True)
class Settings:
    jenkins_url: str
    jenkins_user: str
    jenkins_token: str
    jenkins_job: str
    github_repo: str
    ollama_url: str
    ollama_model: str


def load_settings() -> Settings:
    return Settings(
        jenkins_url=os.environ.get("JENKINS_URL", "http://jenkins:8080").strip(),
        jenkins_user=_required("JENKINS_USER"),
        jenkins_token=_required("JENKINS_API_TOKEN"),
        jenkins_job=os.environ.get("JENKINS_JOB", "task-tracker-pipeline").strip(),
        github_repo=os.environ.get("GITHUB_REPO", "hari-141-py/task-tracker").strip(),
        ollama_url=os.environ.get("OLLAMA_URL", "http://host.docker.internal:11434").strip(),
        ollama_model=os.environ.get("OLLAMA_MODEL", "qwen2.5:3b").strip(),
    )