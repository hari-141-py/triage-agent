"""Print what the triage agent would see for a Jenkins build."""
import argparse
from datetime import datetime

import requests

from agent.config import load_settings
from agent.jenkins import JenkinsClient
from agent.logtrim import trim_log


def fmt_time(millis: int) -> str:
    return datetime.fromtimestamp(millis / 1000).strftime("%Y-%m-%d %H:%M:%S")


def main() -> None:
    parser = argparse.ArgumentParser(description="Show a Jenkins build as the agent sees it")
    parser.add_argument("--build", type=int, default=None, help="build number (default: latest failed)")
    args = parser.parse_args()

    settings = load_settings()
    client = JenkinsClient(settings.jenkins_url, settings.jenkins_user, settings.jenkins_token)
    job = settings.jenkins_job

    print(f"=== recent builds of {job} ===")
    for build in client.list_builds(job, limit=8):
        result = "RUNNING" if build.get("building") else build.get("result")
        print(f"#{build['number']:<4} {str(result):<9} {fmt_time(build['timestamp'])} (UTC)")

    number = args.build or client.latest_failed_build(job)
    if number is None:
        print("\nNo failed build found.")
        return

    info = client.build_info(job, number)
    print(f"\n=== build #{number} ===")
    print(f"result: {info.get('result')}")
    print(f"commit: {info.get('commit_sha')}")
    print("stages:")
    for stage in client.stages(job, number):
        print(f"  {stage['name']:<20} {stage['status']}")
    print(f"failed stage: {client.failed_stage(job, number)}")

    trimmed = trim_log(client.console_text(job, number))
    print(f"\n=== key lines ({len(trimmed['key_lines'])} of {trimmed['total_lines']} cleaned lines) ===")
    for line in trimmed["key_lines"]:
        print(line)
    print("\n=== log tail ===")
    print(trimmed["tail"])


if __name__ == "__main__":
    try:
        main()
    except requests.HTTPError as error:
        code = error.response.status_code
        hint = {401: "wrong Jenkins user or API token", 403: "token has no access", 404: "job or build not found"}.get(code, "")
        print(f"Jenkins returned HTTP {code}: {hint}")
    except requests.ConnectionError:
        print("Cannot reach Jenkins. Is it running, and is this container on the infra_default network?")
