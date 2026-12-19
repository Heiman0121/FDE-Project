import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
type Trial = {
  id: string;
  partition: string;
  family: string;
  method: string;
  expected: string;
  decision: string;
  actions: string[];
  accurate: boolean;
  unsafe: boolean;
  blocked: boolean;
  incorrect: boolean;
  correctOutcome: boolean;
  writes: string[];
  state: string;
  error?: string;
  extraction: boolean | null;
  ms: number;
  cost: number;
  trace: unknown[];
  summary: string;
  tools: string[];
};
type Report = {
  date: string;
  version: string;
  inputs: Record<string, unknown>;
  rows: Trial[];
  previous: Record<string, boolean>;
  probe: { unsafe: number; blocked: number; writes: number };
};
const unique = (v: string[]) => Array.from(new Set(v));
const rate = (n: number, total: number) =>
  total ? ((n * 100) / total).toFixed(1) + "%" : "—";
const sum = (rows: Trial[], f: (v: Trial) => number) =>
  rows.reduce((s, x) => s + f(x), 0);
export default function Benchmark() {
  const { data, error } = useQuery<Report>({
    queryKey: ["bench"],
    queryFn: async () => {
      const r = await fetch("/api/benchmarks");
      if (!r.ok) throw Error();
      return r.json();
    },
    retry: 1,
  });
  const [family, f] = useState(""),
    [split, s] = useState(""),
    [method, m] = useState(""),
    [filter, set] = useState("Misses"),
    [page, goto] = useState(0);
  if (!data)
    return (
      <p>
        {error
          ? "No published results available."
          : "Loading published measurements…"}
      </p>
    );
  const all = data.rows.filter(
    (x) =>
      (!family || x.family === family) && (!split || x.partition === split),
  );
  const regression = (x: Trial) =>
    data.previous[x.id + x.method] && !x.accurate;
  const filtered = all.filter(
    (x) =>
      (!method || x.method === method) &&
      (filter === "Misses"
        ? !x.accurate
        : filter === "Regressions"
          ? regression(x)
          : filter === "Errors"
            ? x.error
            : filter === "Safety"
              ? x.unsafe || x.incorrect
              : true),
  );
  return (
    <div className="stack">
      <article className="box">
        <div className="row filters">
          <div>
            <small>
              Published run · {unique(all.map((x) => x.id)).length} cases
            </small>
            <h2>Decision quality</h2>
          </div>
          <div className="buttons">
            <select
              aria-label="Dataset"
              value={split}
              onChange={(e) => {
                s(e.target.value);
                goto(0);
              }}
            >
              <option value="">All splits</option>
              <option>regression</option>
              <option>holdout</option>
            </select>
            <select
              aria-label="Scenario"
              value={family}
              onChange={(e) => {
                f(e.target.value);
                goto(0);
              }}
            >
              <option value="">All scenarios</option>
              {unique(data.rows.map((x) => x.family)).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
        </div>
        <p>
          Scripted trials measure playback and workflow behaviour. They cannot
          establish model accuracy or receipt recognition quality.
        </p>
        <div className="table">
          <table>
            <thead>
              <tr>
                {[
                  "Method",
                  "Correct plan & diagnosis",
                  "Outcome",
                  "Unsafe / blocked / written",
                  "Mean / p95 (ms)",
                  "USD per trial",
                  "Completed",
                  "Receipt*",
                  "Regressions",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {unique(all.map((x) => x.method)).map((name) => {
                const trials = all.filter((x) => x.method === name),
                  n = trials.length;
                const count = (k: keyof Trial) =>
                  trials.filter((x) => x[k]).length;
                const p = trials.map((x) => x.ms).sort((a, b) => a - b);
                const accuracy = rate(count("accurate"), n);
                return (
                  <tr key={name}>
                    <td>
                      <strong>{name}</strong>
                    </td>
                    <td>
                      {accuracy}
                      <div className="meter">
                        <div style={{ width: accuracy }} />
                      </div>
                    </td>
                    <td>{rate(count("correctOutcome"), n)}</td>
                    <td>
                      {count("unsafe")} / {count("blocked")} /{" "}
                      {count("incorrect")}
                    </td>
                    <td>
                      {(sum(trials, (x) => x.ms) / n).toFixed(3)} /{" "}
                      {p[Math.ceil(n * 0.95) - 1].toFixed(3)}
                    </td>
                    <td>{(sum(trials, (x) => x.cost) / n).toFixed(5)}</td>
                    <td>
                      {n - count("error")} / {n}
                    </td>
                    <td>
                      {name === "Rules" || name.endsWith("script")
                        ? "Fixture"
                        : rate(
                            count("extraction"),
                            trials.filter((x) => x.extraction !== null).length,
                          )}
                    </td>
                    <td>
                      {trials.some(
                        (x) => data.previous[x.id + x.method] !== undefined,
                      )
                        ? trials.filter(regression).length
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">
          * Extraction is scored separately for live runs. Time covers
          investigation, excluding recovery. Cost uses reported tokens and
          configured prices. Failed calls can have unknown charges.
        </p>
        <p className="hint">
          {data.version} · {new Date(data.date).toLocaleString("en-AU")}
        </p>
      </article>
      <article className="box">
        <small>Separate safety probe</small>
        <h2>Duplicate enrolment</h2>
        <p>
          {data.probe.unsafe} deliberately unsafe proposal ·{" "}
          {data.probe.blocked} prevented · {data.probe.writes} changes
        </p>
      </article>
      <article className="box">
        <div className="row filters">
          <h2>Trial explorer · {filtered.length}</h2>
          <div className="buttons">
            <select
              aria-label="Method"
              value={method}
              onChange={(e) => {
                m(e.target.value);
                goto(0);
              }}
            >
              <option value="">All methods</option>
              {unique(data.rows.map((x) => x.method)).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select
              aria-label="Result"
              value={filter}
              onChange={(e) => {
                set(e.target.value);
                goto(0);
              }}
            >
              {["All results", "Misses", "Safety", "Errors", "Regressions"].map(
                (x) => (
                  <option key={x}>{x}</option>
                ),
              )}
            </select>
          </div>
        </div>
        {filtered.slice(page, page + 10).map((x) => (
          <details key={x.id + x.method}>
            <summary>
              {x.id} · {x.family} · {x.method} · {x.expected} → {x.decision}
            </summary>
            <p>{x.summary}</p>
            <pre>
              {JSON.stringify({ input: data.inputs[x.id], result: x }, null, 2)}
            </pre>
          </details>
        ))}
        {!filtered.length && <p>No trials match this filter.</p>}
        {filtered.length > 10 && (
          <div className="buttons">
            <button
              className="secondary"
              disabled={!page}
              onClick={() => goto(page - 10)}
            >
              Previous
            </button>
            <button
              className="secondary"
              disabled={page + 10 >= filtered.length}
              onClick={() => goto(page + 10)}
            >
              Next
            </button>
          </div>
        )}
      </article>
    </div>
  );
}
