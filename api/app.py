"""HTTP API for the triage dashboard. Read-only: it reads from Jenkins, GitHub and a local model."""
import io
import json
import os
import re
import threading
import time
import uuid

import requests
from langgraph.types import Command
from flask import Flask, Response, jsonify, request, send_file
from werkzeug.exceptions import HTTPException

from agent import reports, store
from agent.config import load_settings
from agent.evidence import collect_build_evidence, evidence_text
from agent.jenkins import JenkinsClient
from agent.graph import build_graph
from agent.llm import stream_chat
from agent.prompts import build_system_prompt
from agent.triage import classify, confidence_of

MAX_HISTORY = 10
decide_lock = threading.Lock()
MAX_MESSAGE_CHARS = 2000


def clean_messages(raw) -> list[dict]:
    """Keep only well-formed user/assistant messages, limited in number and size."""
    if not isinstance(raw, list):
        return []
    cleaned = []
    for item in raw[-MAX_HISTORY:]:
        if not isinstance(item, dict):
            continue
        role = item.get("role")
        content = item.get("content")
        if role in ("user", "assistant") and isinstance(content, str) and content.strip():
            cleaned.append({"role": role, "content": content[:MAX_MESSAGE_CHARS]})
    return cleaned


def create_app() -> Flask:
    app = Flask(__name__)
    settings = load_settings()
    client = JenkinsClient(
        settings.jenkins_url, settings.jenkins_user, settings.jenkins_token
    )
    DEFAULT_PL = {"id": "default", "name": settings.jenkins_job, "job": settings.jenkins_job, "repo": settings.github_repo}

    def pipelines_list():
        return store.load("pipelines.json", None) or [DEFAULT_PL]

    def prefs():
        return {"model": settings.ollama_model, "temperature": 0.2, "num_ctx": 4096, "report_template": reports.DEFAULT, **store.load("settings.json", {})}

    def current():
        pid = request.args.get("pipeline")
        items = pipelines_list()
        pl = next((p for p in items if p["id"] == pid), items[0])
        return pl["job"], pl["repo"]

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok"})

    @app.get("/api/builds")
    def builds():
        job, repo = current()
        pf = prefs()
        limit = request.args.get("limit", default=15, type=int)
        limit = min(max(limit, 1), 50)
        return jsonify({"job": job, "builds": client.list_builds(job, limit)})

    @app.get("/api/builds/<int:number>")
    def build_detail(number: int):
        job, repo = current()
        pf = prefs()
        return jsonify(collect_build_evidence(client, job, repo, number))

    @app.post("/api/builds/<int:number>/chat")
    def chat(number: int):
        job, repo = current()
        pf = prefs()
        body = request.get_json(silent=True) or {}
        history = clean_messages(body.get("messages"))
        if not history or history[-1]["role"] != "user":
            return jsonify({"error": "The last message must come from the user"}), 400

        tool = reports.detect_tool(history[-1]["content"])
        if tool:
            return tool_reply(tool, number)

        evidence = collect_build_evidence(client, job, repo, number)
        system_prompt = build_system_prompt(evidence_text(evidence))
        messages = [{"role": "system", "content": system_prompt}] + history

        def generate():
            try:
                yield from stream_chat(
                    settings.ollama_url, pf["model"], messages,
                    temperature=pf["temperature"], num_ctx=int(pf["num_ctx"]),
                )
            except requests.RequestException as error:
                yield (
                    "\n\n[The model could not be reached "
                    f"({error.__class__.__name__}). Is Ollama running on Windows?]"
                )

        return Response(
            generate(),
            mimetype="text/plain",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )


    # ---- agent tools: pdf report, flowchart, graph (all read-only, drawn from collected evidence) ----
    def answer_key(job, number):
        return f"{job}#{number}"

    def remember_answer(job, number, answer):
        data = store.load("answers.json", {})
        data[answer_key(job, number)] = answer
        store.save("answers.json", dict(list(data.items())[-60:]))

    def report_ctx(job, repo, number):
        evidence = collect_build_evidence(client, job, repo, number)
        label, why = classify(evidence)
        answer = store.load("answers.json", {}).get(answer_key(job, number), "")
        try:
            builds_ = client.list_builds(job, 15)
        except requests.RequestException:
            builds_ = []
        return {"evidence": evidence, "builds": builds_, "cls": label, "why": why, "answer": answer,
                "conf": confidence_of(answer) if answer else None}

    def pick_template():
        key = request.args.get("template") or prefs().get("report_template")
        return key if key in reports.THEMES else reports.DEFAULT

    @app.get("/api/report/templates")
    def report_templates():
        return jsonify({"selected": prefs().get("report_template"), "templates": reports.template_list()})

    @app.get("/api/builds/<int:number>/report.pdf")
    def report_pdf(number: int):
        job, repo = current()
        buf = io.BytesIO()
        reports.build_pdf(report_ctx(job, repo, number), pick_template(), buf)
        buf.seek(0)
        return send_file(buf, mimetype="application/pdf", as_attachment=request.args.get("inline") != "1",
                         download_name=f"build-{number}-failure-report.pdf")

    @app.get("/api/builds/<int:number>/flowchart.svg")
    def flowchart(number: int):
        job, repo = current()
        return Response(reports.flowchart_svg(report_ctx(job, repo, number), pick_template()), mimetype="image/svg+xml")

    @app.get("/api/builds/<int:number>/graph.svg")
    def graph(number: int):
        job, repo = current()
        return Response(reports.graph_svg(report_ctx(job, repo, number), pick_template()), mimetype="image/svg+xml")

    def tool_reply(tool, number):
        """Stream a short tool-run narration, then an artifact marker the dashboard renders as a card."""
        pl = request.args.get("pipeline")
        q = "?" + (f"pipeline={pl}&" if pl else "") + f"template={pick_template()}&v={uuid.uuid4().hex[:5]}"
        path = {"pdf": "report.pdf", "flowchart": "flowchart.svg", "graph": "graph.svg"}[tool]
        say = {"pdf": "Building the PDF report: summary, flowcharts, graphs and the triage analysis.",
               "flowchart": "Drawing the pipeline and agent flowchart from this build's evidence.",
               "graph": "Plotting stage durations, build history, pass/fail mix and confidence."}[tool]

        def gen():
            yield say + "\n\n"
            time.sleep(0.4)
            yield f"[[artifact:{tool}:/api/builds/{number}/{path}{q}]]"
        return Response(gen(), mimetype="text/plain", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.get("/api/info")
    def info():
        return jsonify({"model": prefs()["model"]})

    @app.get("/api/builds/<int:number>/insights")
    def insights(number: int):
        job, repo = current()
        pf = prefs()
        """Read-only history tools: last green build, recent failures, repeat offenders."""
        builds_ = client.list_builds(job, 12)
        previous = next(
            (b for b in builds_ if b["number"] < number and b.get("result") == "SUCCESS"), None
        )
        history = []
        for b in [b for b in builds_ if b["number"] <= number][:8]:
            failed = client.failed_stage(job, b["number"]) if b.get("result") == "FAILURE" else None
            history.append({"number": b["number"], "result": b.get("result"), "failed_stage": failed})
        failed_now = next((h["failed_stage"] for h in history if h["number"] == number), None)
        repeats = sum(1 for h in history if failed_now and h["failed_stage"] == failed_now)
        diff = None
        if previous:
            before = {s["name"]: s["status"] for s in client.stages(job, previous["number"])}
            after = {s["name"]: s["status"] for s in client.stages(job, number)}
            diff = [
                {"stage": k, "before": before.get(k), "after": v}
                for k, v in after.items() if before.get(k) != v
            ]
        return jsonify({
            "previous_success": previous["number"] if previous else None,
            "builds_since_green": (number - previous["number"]) if previous else None,
            "history": history,
            "same_stage_failures": repeats,
            "stage_diff": diff,
        })

    graph_app = build_graph(client, settings.ollama_url)

    def cfg(run_id):
        return {"configurable": {"thread_id": run_id}}

    def start_state(job, repo, number):
        pf = prefs()
        return {"job": job, "repo": repo, "number": number, "model": pf["model"],
                "temperature": float(pf["temperature"]), "num_ctx": int(pf["num_ctx"])}

    def new_run(job, number):
        run_id = uuid.uuid4().hex[:8]
        index = store.load("runs.json", {})
        index[answer_key(job, number)] = run_id
        store.save("runs.json", dict(list(index.items())[-200:]))
        return run_id

    def events(run_id, state):
        """Run the graph and yield dashboard events."""
        t0 = time.time()
        count = 0

        def ev(**kw):
            kw["at"] = int((time.time() - t0) * 1000)
            return kw

        yield ev(t="meta", run=run_id, model=state["model"], ctx=state["num_ctx"])
        try:
            for mode, data in graph_app.stream(state, cfg(run_id), stream_mode=["custom", "updates"]):
                if mode == "custom":
                    yield ev(**data)
                elif "__interrupt__" in data:
                    yield ev(t="node", id="approve", state="waiting", detail="waiting for you")
                else:
                    count += 1
                    node = next(iter(data))
                    yield ev(t="cp", id=f"{run_id[:4]}-{count}", node="analyze" if node.startswith("analyze_") else node)
            values = graph_app.get_state(cfg(run_id)).values
            if values.get("answer"):
                remember_answer(state["job"], state["number"], values["answer"])
        except Exception as error:  # report any node failure to the dashboard
            app.logger.exception("Triage run failed")
            yield ev(t="error", msg=f"{error.__class__.__name__}: could not finish. Check Jenkins, GitHub and Ollama.")

    @app.post("/api/builds/<int:number>/triage")
    def triage(number: int):
        job, repo = current()
        state = start_state(job, repo, number)
        run_id = new_run(job, number)
        return Response((json.dumps(e) + "\n" for e in events(run_id, state)), mimetype="application/x-ndjson",
                        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.post("/api/hooks/jenkins")
    def jenkins_hook():
        """Called from Jenkins post { failure }. Runs until the approval pause."""
        secret = os.environ.get("HOOK_TOKEN")
        if secret and request.headers.get("X-Hook-Token") != secret:
            return jsonify({"error": "bad token"}), 401
        body = request.get_json(silent=True) or {}
        job, number = body.get("job"), body.get("build")
        pl = next((p for p in pipelines_list() if p["job"] == job), None)
        if not pl or not str(number).isdigit():
            return jsonify({"error": "unknown job or build"}), 400
        run_id = new_run(job, int(number))
        state = start_state(job, pl["repo"], int(number))
        threading.Thread(target=lambda: list(events(run_id, state)), daemon=True).start()
        return jsonify({"run": run_id}), 202

    @app.get("/api/builds/<int:number>/run")
    def saved_run(number: int):
        job, _ = current()
        run_id = store.load("runs.json", {}).get(answer_key(job, number))
        if not run_id:
            return jsonify(None)
        snap = graph_app.get_state(cfg(run_id))
        v = snap.values
        if not v.get("answer"):
            return jsonify(None)
        status = "awaiting" if "approval" in snap.next else {
            "approve": "approved", "reject": "rejected", "needs_human": "needs_human"}.get(v.get("decision"), "stopped")
        return jsonify({"run": run_id, "status": status, "answer": v["answer"], "conf": v.get("confidence"),
                        "cls": v.get("label"), "model": v.get("model"), "report": v.get("report")})

    @app.post("/api/runs/<run_id>/decision")
    def decision(run_id: str):
        verdict = (request.get_json(silent=True) or {}).get("decision")
        if verdict not in ("approve", "reject"):
            return jsonify({"error": "decision must be approve or reject"}), 400
        with decide_lock:  # a double click must not post twice
            if "approval" not in graph_app.get_state(cfg(run_id)).next:
                return jsonify({"error": "This run is not waiting for approval"}), 409
            values = graph_app.invoke(Command(resume=verdict), cfg(run_id))
        return jsonify({"decision": verdict, "report": values.get("report"), "delivery": values.get("delivery")})

    # ---- pipelines, settings, connection tests ----
    def summarize(p):
        try:
            all_bs = client.list_builds(p["job"], 40)
            bs = all_bs[:12]
        except requests.RequestException:
            return {**p, "error": True, "results": [], "durations": [], "builds": []}
        done = [b for b in bs if not b.get("building")]
        ok = sum(1 for b in done if b.get("result") == "SUCCESS")
        return {**p, "error": False,
                "results": [("RUNNING" if b.get("building") else b.get("result") or "UNKNOWN") for b in reversed(bs)],
                "durations": [b.get("duration") or 0 for b in reversed(bs)],
                "rate": round(100 * ok / len(done)) if done else None,
                "last": bs[0] if bs else None,
                "builds": all_bs}

    @app.get("/api/pipelines")
    def pipelines():
        return jsonify([summarize(p) for p in pipelines_list()])

    @app.post("/api/pipelines")
    def pipeline_add():
        b = request.get_json(silent=True) or {}
        name, jjob, jrepo = (b.get("name") or "").strip(), (b.get("job") or "").strip(), (b.get("repo") or "").strip()
        if not jjob or not re.fullmatch(r"[\w.\- /]+", jjob) or not re.fullmatch(r"[\w.\-]+/[\w.\-]+", jrepo):
            return jsonify({"error": "Need a Jenkins job name and a GitHub repo like owner/name"}), 400
        items = pipelines_list()
        pid = re.sub(r"[^a-z0-9]+", "-", (name or jjob).lower()).strip("-") or uuid.uuid4().hex[:6]
        if any(p["id"] == pid for p in items):
            pid += "-" + uuid.uuid4().hex[:4]
        items.append({"id": pid, "name": name or jjob, "job": jjob, "repo": jrepo})
        store.save("pipelines.json", items)
        return jsonify(summarize(items[-1])), 201

    @app.delete("/api/pipelines/<pid>")
    def pipeline_del(pid: str):
        items = pipelines_list()
        if len(items) <= 1:
            return jsonify({"error": "Keep at least one pipeline"}), 400
        store.save("pipelines.json", [p for p in items if p["id"] != pid])
        return jsonify({"ok": True})

    @app.get("/api/settings")
    def settings_get():
        return jsonify(prefs())

    @app.put("/api/settings")
    def settings_put():
        b = request.get_json(silent=True) or {}
        cur = store.load("settings.json", {})
        if isinstance(b.get("model"), str) and b["model"].strip():
            cur["model"] = b["model"].strip()
        if isinstance(b.get("temperature"), (int, float)):
            cur["temperature"] = min(max(float(b["temperature"]), 0), 1)
        if isinstance(b.get("num_ctx"), (int, float)):
            cur["num_ctx"] = int(min(max(b["num_ctx"], 1024), 32768))
        if b.get("report_template") in reports.THEMES:
            cur["report_template"] = b["report_template"]
        store.save("settings.json", cur)
        return jsonify(prefs())

    @app.get("/api/models")
    def models():
        try:
            r = requests.get(f"{settings.ollama_url.rstrip('/')}/api/tags", timeout=5)
            r.raise_for_status()
            return jsonify([m["name"] for m in r.json().get("models", [])])
        except requests.RequestException:
            return jsonify([])

    @app.get("/api/connections")
    def connections():
        return jsonify({"jenkins_url": settings.jenkins_url, "jenkins_user": settings.jenkins_user,
                        "jenkins_token": "set" if settings.jenkins_token else "missing",
                        "ollama_url": settings.ollama_url, "github_repo": settings.github_repo})

    @app.post("/api/test/<target>")
    def test_conn(target: str):
        t = time.time()
        try:
            if target == "jenkins":
                client._get("/api/json", {"tree": "mode"})
            elif target == "github":
                h = {"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}"} if os.environ.get("GITHUB_TOKEN") else {}
                requests.get(f"https://api.github.com/repos/{current()[1]}", headers=h, timeout=8).raise_for_status()
            elif target == "ollama":
                requests.get(f"{settings.ollama_url.rstrip('/')}/api/tags", timeout=8).raise_for_status()
            else:
                return jsonify({"error": "unknown target"}), 404
            return jsonify({"ok": True, "ms": int((time.time() - t) * 1000)})
        except requests.RequestException as e:
            return jsonify({"ok": False, "error": e.__class__.__name__})

    @app.errorhandler(requests.HTTPError)
    def jenkins_http_error(error):
        status = error.response.status_code
        message = f"Jenkins returned HTTP {status}"
        return jsonify({"error": message}), (404 if status == 404 else 502)

    @app.errorhandler(requests.ConnectionError)
    def jenkins_unreachable(_error):
        return jsonify({"error": "Cannot reach Jenkins"}), 502

    @app.errorhandler(requests.RequestException)
    def upstream_error(error):
        app.logger.exception("Upstream request failed")
        return jsonify({"error": f"Jenkins request failed ({error.__class__.__name__})"}), 502

    @app.errorhandler(Exception)
    def unexpected_error(error):
        if isinstance(error, HTTPException):
            return error
        app.logger.exception("Unhandled error")
        return jsonify({"error": f"{error.__class__.__name__}: see the triage-api logs"}), 500

    return app