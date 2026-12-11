"""Streaming client for a local Ollama server."""
import json
from collections.abc import Iterator

import requests


def stream_chat(
    base_url: str,
    model: str,
    messages: list[dict],
    temperature: float = 0.2,
    num_ctx: int = 4096,
    read_timeout: int = 300,
) -> Iterator[str]:
    """Yield the model's answer piece by piece."""
    payload = {
        "model": model,
        "messages": messages,
        "stream": True,
        "options": {"temperature": temperature, "num_ctx": num_ctx},
    }
    with requests.post(
        f"{base_url.rstrip('/')}/api/chat",
        json=payload,
        stream=True,
        timeout=(10, read_timeout),
    ) as response:
        response.raise_for_status()
        for line in response.iter_lines():
            if not line:
                continue
            data = json.loads(line)
            chunk = data.get("message", {}).get("content", "")
            if chunk:
                yield chunk
            if data.get("done"):
                break