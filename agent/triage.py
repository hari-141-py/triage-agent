"""Triage run helpers: rule-based classifier, analyzer hints, confidence parsing.

The classifier is plain code on purpose (small models are weak at routing).
Only the explanation step uses the local model.
"""
import re

CLASSES = ("test", "build", "sonar", "docker", "infra")

_RULES = [
    ("sonar", ("sonar", "quality gate")),
    ("docker", ("docker", "dockerfile", "image build", "registry")),
    ("test", ("pytest", "assertionerror", "unit test", "test_", "tests failed", "failed tests", "jest", "junit")),
    ("infra", ("connection refused", "no space left", "timed out", "timeout", "permission denied", "agent went offline", "oom", "cannot connect")),
]

HINTS = {
    "test": "Focus on the failing test: quote the assertion, compare expected vs actual, and find the changed line that explains it.",
    "sonar": "Focus on the quality gate: name the rule or metric that failed and the file it points at.",
    "docker": "Focus on the Dockerfile or image build step: name the failing instruction and why it failed.",
    "infra": "This looks like an environment problem, not a code problem. Say what resource or service was unavailable.",
    "build": "Focus on the compile, install or packaging error: quote the first real error, not the cascade after it.",
}


def classify(evidence: dict) -> tuple[str, str]:
    haystack = " ".join(
        [evidence.get("failed_stage") or "", *evidence["log"]["key_lines"]]
    ).lower()
    for label, words in _RULES:
        for word in words:
            if word in haystack:
                return label, f"matched '{word}' in the failed stage / key log lines"
    return "build", "no specific signal found, defaulting to build"


TASK_PROMPT = (
    "Triage this build. Answer in markdown with exactly these three sections and nothing else:\n"
    "## Cause\nOne or two sentences. Name the file or stage.\n"
    "## Fix\nOne or two sentences, then the change as a fenced ```diff block when a code change is needed.\n"
    "## Confidence\nOne word (high, medium or low), then one short reason.\n"
    "{hint}"
)


def confidence_of(answer: str) -> str:
    match = re.search(r"##\s*Confidence\s*\n+\W*(high|medium|low)", answer, re.I)
    return match.group(1).lower() if match else "unknown"
