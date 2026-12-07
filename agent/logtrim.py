"""Shrink a Jenkins console log to the evidence a small model can use."""
import re

ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")

NOISE = [
    re.compile(r"^\[Pipeline\]"),
    re.compile(r"^Stage \".*\" skipped due to earlier failure"),
    re.compile(
        r"^[0-9a-f]{12}: (Waiting|Pulling fs layer|Downloading|Extracting|"
        r"Verifying Checksum|Download complete|Pull complete|Pushed|Layer already exists)"
    ),
    re.compile(r"^\s*---> (Using cache|Running in|Removed intermediate container)"),
    re.compile(r"^\s*---> [0-9a-f]{12}$"),
    re.compile(r"^Sending build context to Docker daemon"),
    re.compile(r"^ > git "),
    re.compile(r"^DEPRECATED: The legacy builder"),
    re.compile(r"^\s+Install the buildx component"),
    re.compile(r"^\s+https://docs\.docker\.com/go/buildx/"),
    re.compile(r"^ha:////"),
]

KEY = re.compile(
    r"(FAILED|ERROR|Error|error:|Traceback|AssertionError|assert |non-zero code|"
    r"exit code|denied|unauthorized|Killed|No such file|not found|timed out|Timeout has been exceeded)"
)


def clean_lines(text: str) -> list[str]:
    lines: list[str] = []
    for raw in text.splitlines():
        line = ANSI.sub("", raw).rstrip()
        if not line.strip():
            continue
        if any(pattern.search(line) for pattern in NOISE):
            continue
        if lines and lines[-1] == line:
            continue
        lines.append(line)
    return lines


def key_lines(lines: list[str], limit: int = 25) -> list[str]:
    seen: set[str] = set()
    found: list[str] = []
    for line in lines:
        if KEY.search(line) and line not in seen:
            seen.add(line)
            found.append(line)
    return found[-limit:]


def trim_log(
    text: str, tail_lines: int = 60, key_limit: int = 25, max_chars: int = 6000
) -> dict:
    lines = clean_lines(text)
    keys = key_lines(lines, key_limit)
    tail = "\n".join(lines[-tail_lines:])
    if len(tail) > max_chars:
        tail = tail[-max_chars:]
    return {"total_lines": len(lines), "key_lines": keys, "tail": tail}
