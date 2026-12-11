"""The triage agent as a LangGraph state machine.

collect -> classify -> {test|sonar|docker|generic} analyzer -> propose
        -> low confidence: needs_human | otherwise: approval (interrupt) -> report
"""
import os
import sqlite3
from typing import Literal, TypedDict

from langchain_core.prompts import ChatPromptTemplate
from langchain_ollama import ChatOllama
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph
from langgraph.types import RetryPolicy, interrupt
from pydantic import BaseModel, Field

from agent import tools
from agent.evidence import collect_build_evidence
from agent.publish import publish
from agent.triage import HINTS, classify


class Proposal(BaseModel):
    cause: str = Field(min_length=1)
    fix: str = Field(min_length=1)
    diff: str = ""
    confidence: Literal["high", "medium", "low"]
    reason: str = ""


class State(TypedDict, total=False):
    job: str
    repo: str
    number: int
    model: str
    temperature: float
    num_ctx: int
    evidence: dict
    label: str
    findings: str
    confidence: str
    answer: str
    decision: str
    report: str
    delivery: str


PROMPT = ChatPromptTemplate.from_messages([
    ("system", "You triage CI build failures. Use ONLY the evidence. Reply with one JSON object with keys "
               "cause, fix, diff (empty if no code change), confidence (high|medium|low), reason. "
               "If the evidence is not enough, confidence is low."),
    ("human", "{hint}\n\nFailed stage: {stage}\n\nEvidence:\n{findings}"),
])


def render(p: Proposal) -> str:
    diff = f"\n\n```diff\n{p.diff.strip()}\n```" if p.diff.strip() else ""
    return f"## Cause\n{p.cause}\n\n## Fix\n{p.fix}{diff}\n\n## Confidence\n{p.confidence}. {p.reason}"


def build_graph(client, ollama_url: str, checkpointer=None, make_llm=None):
    make_llm = make_llm or (lambda s: ChatOllama(
        base_url=ollama_url, model=s["model"], format="json",
        temperature=min(s["temperature"], 0.2), num_ctx=s["num_ctx"],
        client_kwargs={"timeout": 300}))

    def node_event(name, state, detail=None):
        get_stream_writer()({"t": "node", "id": name, "state": state, "detail": detail})

    def run_tool(t, args):
        out = t.invoke(args)
        get_stream_writer()({"t": "tool", "name": t.name, "result": f"{len(out.splitlines())} lines"})
        return f"[{t.name}]\n{out}"

    def collect(s: State):
        node_event("collect", "running")
        ev = collect_build_evidence(client, s["job"], s["repo"], s["number"])
        node_event("collect", "done", f"{len(ev['stages'])} stages · {ev['log']['total_lines']} log lines")
        return {"evidence": ev}

    def classify_node(s: State):
        node_event("classify", "running")
        label, why = classify(s["evidence"])
        get_stream_writer()({"t": "class", "value": label, "why": why})
        node_event("classify", "done", label)
        return {"label": label}

    def analyzer(kind):
        def run(s: State):
            node_event("analyze", "running", f"{kind} analyzer")
            ev = s["evidence"]
            keys = ev["log"]["key_lines"]
            files = (ev.get("commit") or {}).get("files", [])
            parts = [run_tool(tools.jenkins_log_tail, {"key_lines": keys}),
                     run_tool(tools.changed_files, {"files": files})]
            if kind == "test":
                parts += [run_tool(tools.test_output_parser, {"key_lines": keys}), run_tool(tools.git_diff, {"files": files})]
            elif kind == "sonar":
                parts += [run_tool(tools.sonar_issues, {})]
            elif kind == "docker":
                parts += [run_tool(tools.dockerfile, {"repo": s["repo"], "sha": ev.get("commit_sha") or "HEAD"})]
            else:
                parts += [run_tool(tools.log_search, {"key_lines": keys}), run_tool(tools.git_diff, {"files": files})]
            return {"findings": "\n\n".join(parts)}
        return run

    def propose(s: State):
        findings = s["findings"][: s["num_ctx"] * 3]
        messages = PROMPT.format_messages(hint=HINTS[s["label"]], stage=s["evidence"].get("failed_stage"), findings=findings)
        get_stream_writer()({"t": "ctx", "used": sum(len(m.content) for m in messages) // 4, "max": s["num_ctx"]})
        llm, proposal = make_llm(s), None
        for attempt in (1, 2):  # validate, retry once
            raw = llm.invoke(messages).content
            try:
                proposal = Proposal.model_validate_json(raw)
                break
            except ValueError:
                get_stream_writer()({"t": "tool", "name": "pydantic.validate", "result": f"invalid output, attempt {attempt}"})
        if proposal is None:
            proposal = Proposal(cause="The model did not return a valid answer.", fix="Review the log manually.", confidence="low")
        answer = render(proposal)
        w = get_stream_writer()
        w({"t": "token", "v": answer})
        w({"t": "confidence", "value": proposal.confidence})
        node_event("analyze", "done")
        node_event("propose", "done", f"confidence {proposal.confidence}")
        return {"answer": answer, "confidence": proposal.confidence}

    def needs_human(s: State):
        node_event("approve", "failed", "needs a human")
        return {"decision": "needs_human"}

    def approval(s: State):
        decision = interrupt({"answer": s["answer"]})  # pauses; state is checkpointed
        return {"decision": decision}

    def report(s: State):
        body = (f"# Triage report: {s['job']} #{s['number']}\n\n{s['answer']}\n\n_Approved by a human._\n")
        delivery = publish(s["repo"], s["evidence"].get("commit_sha"), f"Triage: {s['job']} #{s['number']}", body)
        node_event("report", "done", delivery)
        return {"report": body, "delivery": delivery}

    g = StateGraph(State)
    g.add_node("collect", collect, retry_policy=RetryPolicy(max_attempts=3))
    g.add_node("classify", classify_node)
    lanes = ("test", "sonar", "docker", "generic")
    for kind in lanes:
        g.add_node(f"analyze_{kind}", analyzer(kind))
        g.add_edge(f"analyze_{kind}", "propose")
    g.add_node("propose", propose, retry_policy=RetryPolicy(max_attempts=2))
    g.add_node("needs_human", needs_human)
    g.add_node("approval", approval)
    g.add_node("report", report)
    g.add_edge(START, "collect")
    g.add_edge("collect", "classify")
    g.add_conditional_edges("classify", lambda s: f"analyze_{s['label'] if s['label'] in lanes else 'generic'}",
                            [f"analyze_{k}" for k in lanes])
    g.add_conditional_edges("propose", lambda s: "needs_human" if s["confidence"] == "low" else "approval",
                            ["needs_human", "approval"])
    g.add_conditional_edges("approval", lambda s: "report" if s["decision"] == "approve" else END, ["report", END])
    g.add_edge("needs_human", END)
    g.add_edge("report", END)

    if checkpointer is None:
        data = os.environ.get("DATA_DIR", "data")
        os.makedirs(data, exist_ok=True)
        checkpointer = SqliteSaver(sqlite3.connect(os.path.join(data, "checkpoints.sqlite"), check_same_thread=False))
    return g.compile(checkpointer=checkpointer)
