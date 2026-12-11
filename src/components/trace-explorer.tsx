"use client";

import { useEffect, useMemo, useState } from "react";
import type { TraceSpan } from "@/types/domain";

export function TraceExplorer(props: { runId: string; initial: TraceSpan[]; live: boolean }) {
  const [spans, setSpans] = useState(props.initial);
  const [selected, setSelected] = useState(props.initial[0]?.id ?? "");
  const [agent, setAgent] = useState("all");
  const [kind, setKind] = useState("all");
  const [errorsOnly, setErrorsOnly] = useState(false);

  useEffect(() => {
    if (!props.live) return;
    const source = new EventSource(`/api/runs/${props.runId}/trace/stream`);
    source.onmessage = (event) => {
      const next = JSON.parse(event.data) as TraceSpan[];
      setSpans(next);
    };
    source.onerror = () => source.close();
    return () => source.close();
  }, [props.live, props.runId]);

  const filtered = useMemo(
    () =>
      spans.filter((span) => {
        if (agent !== "all" && span.agent !== agent) return false;
        if (kind !== "all" && span.kind !== kind) return false;
        if (errorsOnly && span.status !== "error") return false;
        return true;
      }),
    [spans, agent, kind, errorsOnly],
  );
  const current = filtered.find((span) => span.id === selected) ?? filtered[0];
  const agents = Array.from(new Set(spans.map((span) => span.agent).filter(Boolean)));
  const kinds = Array.from(new Set(spans.map((span) => span.kind)));

  return (
    <div>
      <div className="filters">
        <label>
          Agent
          <select value={agent} onChange={(event) => setAgent(event.target.value)}>
            <option value="all">All</option>
            {agents.map((item) => (
              <option key={item} value={item ?? ""}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Kind
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="all">All</option>
            {kinds.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="check-label">
          <input type="checkbox" checked={errorsOnly} onChange={(event) => setErrorsOnly(event.target.checked)} /> Errors only
        </label>
        <a className="btn secondary" href={`/api/runs/${props.runId}/trace?download=1`}>Download JSON</a>
      </div>
      <div className="trace">
        <div className="span-list" role="list">
          {filtered.map((span) => (
            <button
              key={span.id}
              type="button"
              className={`span-item ${current?.id === span.id ? "active" : ""}`}
              style={{ marginLeft: span.parentSpanId ? 12 : 0 }}
              onClick={() => setSelected(span.id)}
            >
              <strong>{span.name}</strong>
              <div>{span.kind} · {span.status} · {span.durationMs ?? "…"} ms</div>
            </button>
          ))}
        </div>
        <article className="card">
          {current ? (
            <>
              <h2>{current.name}</h2>
              <p>{current.agent ?? "system"} · {current.kind} · {current.status}</p>
              {typeof current.metadata.reasoningSummary === "string" ? <p>{current.metadata.reasoningSummary}</p> : null}
              {typeof current.metadata.reason === "string" ? <p>{current.metadata.reason}</p> : null}
              <h3>Input</h3>
              <pre className="pre">{JSON.stringify(current.input, null, 2)}</pre>
              <h3>Output</h3>
              <pre className="pre">{JSON.stringify(current.output, null, 2)}</pre>
              {current.error ? <p role="alert">{current.error}</p> : null}
            </>
          ) : (
            <p>No spans match these filters.</p>
          )}
        </article>
      </div>
    </div>
  );
}
