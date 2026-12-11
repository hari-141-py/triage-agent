"""Deliver an APPROVED report. Called only by the report node, never by the model."""
import os
import smtplib
from email.message import EmailMessage

import requests


def publish(repo: str, sha: str | None, subject: str, body: str) -> str:
    token = os.environ.get("GITHUB_TOKEN")
    try:
        if token and sha:
            h = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
            api = f"https://api.github.com/repos/{repo}"
            prs = requests.get(f"{api}/commits/{sha}/pulls", headers=h, timeout=10)
            prs.raise_for_status()
            url = f"{api}/issues/{prs.json()[0]['number']}/comments" if prs.json() else f"{api}/commits/{sha}/comments"
            requests.post(url, headers=h, json={"body": body}, timeout=10).raise_for_status()
            return "posted to the pull request" if prs.json() else "posted as a commit comment"
        if os.environ.get("SMTP_HOST") and os.environ.get("REPORT_EMAIL"):
            msg = EmailMessage()
            msg["Subject"], msg["To"] = subject, os.environ["REPORT_EMAIL"]
            msg["From"] = os.environ.get("SMTP_USER") or os.environ["REPORT_EMAIL"]
            msg.set_content(body)
            with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.environ.get("SMTP_PORT", 587)), timeout=15) as s:
                s.starttls()
                if os.environ.get("SMTP_USER"):
                    s.login(os.environ["SMTP_USER"], os.environ.get("SMTP_PASSWORD", ""))
                s.send_message(msg)
            return "emailed"
    except (requests.RequestException, OSError) as e:
        return f"delivery failed ({e.__class__.__name__}), report kept locally"
    return "saved locally (set GITHUB_TOKEN or SMTP_HOST to deliver)"
