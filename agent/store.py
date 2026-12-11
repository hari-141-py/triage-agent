"""Tiny JSON file store for pipelines and settings (mount DATA_DIR as a volume to keep them)."""
import json
import os
import threading

DATA = os.environ.get("DATA_DIR", "data")
_lock = threading.Lock()


def load(name, default):
    try:
        with open(os.path.join(DATA, name), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def save(name, obj):
    with _lock:
        os.makedirs(DATA, exist_ok=True)
        with open(os.path.join(DATA, name), "w", encoding="utf-8") as f:
            json.dump(obj, f, indent=2)
