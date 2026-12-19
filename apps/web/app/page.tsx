"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  GraduationCap,
  ShieldCheck,
  RotateCcw,
  ArrowRight,
  ArrowUp,
  Check,
  Clock3,
  BookOpen,
  ReceiptText,
  Paperclip,
  ChartNoAxesCombined,
  FlaskConical,
  Sparkles,
  ChevronDown,
  Monitor,
  LockKeyhole,
  X,
  Rows3,
  Layers,
  LoaderCircle,
} from "lucide-react";
import type { View } from "../server/service";
import { catalog, policy, type Action } from "@northbank/contracts";
import Artwork from "./art";
import Benchmark from "./benchmark";
type Item = View["items"][number];
type Send = (
  kind: string,
  data?: Record<string, unknown>,
) => Promise<string | undefined>;
const client = new QueryClient();
const money = (v: number) => "$" + (v / 100).toFixed(0);
const time = (v: number) =>
  new Date(v).toLocaleTimeString("en-AU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
const find = (p: Item) => catalog.find((c) => c.code === p.course)!;
const labels: Record<Action, string> = {
  rebuild: "Rebuild the order from the saved checkout",
  link: "Link the existing payment and confirm paid status",
  enrol: "Check eligibility and complete enrolment",
  verify: "Verify one payment, one enrolment and course access",
};
const headers = { "Content-Type": "application/json", "X-Sandbox": "1" };
async function get() {
  let res = await fetch("/api/state");
  if (res.status === 204)
    res = await fetch("/api/start", { method: "POST", headers, body: "{}" });
  if (!res.ok) throw Error("Server unavailable");
  return res.json() as Promise<View>;
}
export default function Page() {
  return (
    <QueryClientProvider client={client}>
      <Dashboard />
    </QueryClientProvider>
  );
}
function Dashboard() {
  const qc = useQueryClient();
  const { data: v, error } = useQuery({
    queryKey: ["session"],
    queryFn: get,
    refetchInterval: 1500,
    retry: 1,
  });
  const [busy, setBusy] = useState(false),
    [problem, setProblem] = useState(""),
    [bench, setBench] = useState(false);
  const [scenario, setScenario] = useState("enrolment"),
    [panel, setPanel] = useState(""),
    [selected, setSelected] = useState("");
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (panel) modal.current?.showModal();
    else modal.current?.close();
  }, [panel]);
  if (!v)
    return (
      <main className="loading">
        {error ? (
          "Unable to connect. Refresh to retry."
        ) : (
          <LoaderCircle className="animate-spin" />
        )}
      </main>
    );
  const staff = v.role === "staff",
    current = v.items.find((x) => x.id === selected);
  const send: Send = async (kind, data = {}) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      await qc.cancelQueries({ queryKey: ["session"] });
      const response = await fetch("/api/command", {
        method: "POST",
        headers,
        body: JSON.stringify({ kind, run: v.run, ...data }),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "Please try again.");
      await qc.cancelQueries({ queryKey: ["session"] });
      qc.setQueryData(["session"], body);
      if (kind === "checkout") {
        setSelected(body.items[0].id);
        setPanel("Checkout");
      }
      if (["role", "reset", "pay", "live"].includes(kind)) {
        setPanel("");
        setBench(false);
        setSelected("");
      }
      return body.answer;
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Request failed");
      void qc.invalidateQueries({ queryKey: ["session"] });
    } finally {
      setBusy(false);
    }
  };
  const role = async (role: string) => {
    if (role !== v.role) await send("role", { role });
    setBench(false);
  };
  const items = v.items.filter((p) => (staff ? p.paidAt : true));
  const message = problem || (error ? "Reconnecting to the server…" : "");
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="brand">
            <span className="logo">
              <Layers size={22} />
            </span>
            Northbank<span className="subbrand">University</span>
          </div>
          <nav>
            {[
              ["Student", GraduationCap],
              ["Staff", ShieldCheck],
              ["Benchmarks", ChartNoAxesCombined],
            ].map(([text, Icon], i) => (
              <button
                key={i}
                aria-pressed={bench ? i === 2 : staff ? i === 1 : i === 0}
                onClick={async () => {
                  await role(i ? "staff" : "student");
                  if (i === 2) setBench(true);
                }}
              >
                <Icon size={17} />
                {String(text)}
              </button>
            ))}
          </nav>
          <div className="actions">
            <button
              className="plain"
              title="Reset simulation"
              onClick={() => setPanel("Reset simulation")}
            >
              <RotateCcw size={16} />
              Reset
            </button>
            <span className="avatar">{staff ? "ST" : "AL"}</span>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="strip">
          <div>
            <FlaskConical size={16} />
            <strong>Sandbox</strong>
            <span className="divider" />{" "}
            <button
              className="minimal"
              onClick={() => setPanel("Investigation mode")}
            >
              <span className="dot" />
              {v.live ? "Live AI" : "Recorded responses"}
              <ChevronDown size={13} />
            </button>
          </div>
          {!staff ? (
            <label>
              Checkout scenario
              <select
                aria-label="Checkout scenario"
                disabled={busy}
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
              >
                <option value="enrolment">Enrolment failed</option>
                <option value="pending">Payment not linked</option>
                <option value="missing">Missing order</option>
                <option value="healthy">Successful purchase</option>
              </select>
            </label>
          ) : (
            <span>Simulated staff access</span>
          )}
        </div>
        {message && !panel && <p role="alert">{message}</p>}
        <section className="heading">
          <div>
            <span className="overline">
              {bench
                ? "Evaluation lab"
                : staff
                  ? "Operations"
                  : "Student portal"}
            </span>
            <h1>
              {bench
                ? "Investigation benchmarks"
                : staff
                  ? "Recovery queue"
                  : items.length
                    ? "My purchases"
                    : "Short courses"}
            </h1>
            <p>
              {bench
                ? "Compare decisions against the same synthetic cases."
                : staff
                  ? "Review the records and approve each recovery as a single plan."
                  : items.length
                    ? "Track enrolment and access your course materials."
                    : "Choose a course and try the simulated checkout."}
            </p>
          </div>
          {!!items.length && !bench && (
            <button
              className="secondary"
              onClick={() => role(staff ? "student" : "staff")}
            >
              {staff ? "Student portal" : "Review as staff"}
              <ArrowRight size={16} />
            </button>
          )}
        </section>
        {bench ? (
          <Benchmark />
        ) : staff ? (
          <div className="stack">
            {!items.length && (
              <article className="empty">
                <Rows3 />
                <h2>No purchases yet</h2>
                <button onClick={() => role("student")}>
                  Start a checkout
                </button>
              </article>
            )}
            {items.map((p) => (
              <Review key={p.id} p={p} send={send} busy={busy} />
            ))}
          </div>
        ) : (
          <div className="columns">
            <div className="stack">
              {items.map((p) => (
                <article className="box" key={p.id}>
                  <div className="row">
                    <small>{p.course}</small>
                    <Status p={p} />
                  </div>
                  <h2>{find(p).title}</h2>
                  {p.paidAt ? (
                    <>
                      <p className="meta">
                        {p.order || "Order unavailable"} · {p.payment} ·{" "}
                        {money(find(p).cents)} AUD
                      </p>
                      <ol className="timeline" aria-live="polite">
                        {p.history.map((e, i) => (
                          <li key={i}>
                            <Check size={15} />
                            {e.text}
                            <time>{time(e.time)}</time>
                          </li>
                        ))}
                      </ol>
                      {p.state === "Processing" && (
                        <p className="hint">
                          Automatic review starts after {v.wait / 1000} seconds.
                          You can request help now.
                        </p>
                      )}
                      <div className="buttons">
                        {p.access ? (
                          <button
                            onClick={() => {
                              setSelected(p.id);
                              setPanel("Course materials");
                            }}
                          >
                            Open course
                            <BookOpen size={16} />
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setSelected(p.id);
                              document
                                .getElementById("support")
                                ?.scrollIntoView({
                                  behavior: "smooth",
                                  block: "center",
                                });
                              void send("report", {
                                id: p.id,
                                text: "I paid but have no access.",
                              }).then((a) => {
                                if (a)
                                  window.dispatchEvent(
                                    new CustomEvent("reply", { detail: a }),
                                  );
                              });
                            }}
                          >
                            {p.ticket ? "Check status" : "Get help"}
                            <ArrowRight size={16} />
                          </button>
                        )}
                        <a
                          className="secondary"
                          href={"/api/receipts/" + p.id}
                          download
                        >
                          <ReceiptText size={16} />
                          Sample receipt
                        </a>
                      </div>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setSelected(p.id);
                        setPanel("Checkout");
                      }}
                    >
                      Continue checkout
                    </button>
                  )}
                </article>
              ))}
              {items.length === 1 && <h2>Other courses</h2>}
              <div className="cards">
                {catalog
                  .filter((c) => !items.some((p) => p.course === c.code))
                  .map((c) => (
                    <article className="course" key={c.code}>
                      <Artwork design={c.code === "UXD201"} />
                      <div className="inset">
                        <small>{c.code}</small>
                        <h2>{c.title}</h2>
                        <div className="meta">
                          <Clock3 />
                          {c.duration}
                          <span>·</span>
                          <Monitor />
                          Online
                        </div>
                        <p className="meta">Starts {c.intake}</p>
                        <div className="price">
                          <strong>
                            {money(c.cents)} <small>AUD</small>
                          </strong>
                          <button
                            disabled={busy}
                            onClick={() => send("checkout", { course: c.code })}
                          >
                            Enrol now
                            <ArrowRight size={16} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
              </div>
            </div>
            <Assistant
              key={v.run}
              items={items}
              selected={selected}
              select={setSelected}
              send={send}
              busy={busy}
              live={v.live}
            />
          </div>
        )}
        <footer>
          Northbank is a fictional university. All records and payments are
          simulated.
        </footer>
      </main>
      <dialog ref={modal} onCancel={() => setPanel("")} aria-label={panel}>
        <div className="row">
          <h2>{panel}</h2>
          <button
            aria-label="Close"
            className="plain"
            onClick={() => setPanel("")}
          >
            <X size={19} />
          </button>
        </div>
        {panel === "Checkout" && current && (
          <>
            <h3>{find(current).title}</h3>
            <p>{find(current).intake} · Alex Lee</p>
            <hr />
            <div className="row">
              <strong>Total</strong>
              <strong>{money(find(current).cents)} AUD</strong>
            </div>
            <p>No card required. This payment is simulated.</p>
            <button
              disabled={busy}
              onClick={() => send("pay", { id: selected, scenario })}
            >
              <LockKeyhole size={16} />
              Simulate payment
            </button>
          </>
        )}
        {panel === "Reset simulation" && (
          <>
            <p>
              This clears your purchases, approvals and case history and returns
              to recorded mode.
            </p>
            <button onClick={() => send("reset")}>Start fresh</button>
          </>
        )}
        {panel === "Course materials" && current?.access && (
          <>
            <h3>{find(current).title}</h3>
            <p>Welcome, Alex. Your enrolment is active.</p>
            <details>
              <summary>Module 1 · Introduction</summary>
              <p>
                {current.course === "DAT101"
                  ? "Choose a dataset and identify the question you want to answer."
                  : "Map a user journey and mark the moments of friction."}
              </p>
            </details>
          </>
        )}
        {panel === "Investigation mode" && (
          <>
            <p>
              Public sessions use scripted responses matched to the current
              records. Use only fictional details in chat. Approvals and
              recovery run on the real backend.
            </p>
            {v.available ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send("live", {
                    key: new FormData(e.currentTarget).get("key"),
                  });
                  e.currentTarget.reset();
                }}
              >
                <input
                  aria-label="Presenter key"
                  name="key"
                  type="password"
                  placeholder="Presenter key"
                />
                <button>Start fresh in live mode</button>
              </form>
            ) : (
              <p>Live AI is disabled on this server.</p>
            )}
          </>
        )}
        {message && <p role="alert">{message}</p>}
      </dialog>
    </>
  );
}
function Status({ p }: { p: Item }) {
  return (
    <span
      className={
        "status " + (p.access ? "green" : p.state === "Escalated" ? "red" : "")
      }
    >
      {p.state === "Review" ? "Awaiting approval" : p.state}
    </span>
  );
}
function Assistant({
  items,
  selected,
  select,
  send,
  busy,
  live,
}: {
  items: Item[];
  selected: string;
  select: (v: string) => void;
  send: Send;
  busy: boolean;
  live: boolean;
}) {
  const [log, setLog] = useState<string[]>([]),
    [text, setText] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = (e: Event) =>
      setLog((prev) => [...prev, (e as CustomEvent).detail]);
    window.addEventListener("reply", update);
    return () => window.removeEventListener("reply", update);
  }, []);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [log]);
  async function report(message: string, image?: string) {
    if (!message.trim()) return;
    const reply = await send("report", {
      id: selected || undefined,
      text: message,
      image,
    });
    if (reply) {
      setLog((prev) => [...prev, ">" + message, reply]);
      setText("");
    }
  }
  return (
    <aside id="support">
      <div className="assistantTitle">
        <span className="spark">
          <Sparkles size={19} />
        </span>
        <div>
          <strong>Enrolment assistant</strong>
          <p>{live ? "Live AI" : "Recorded responses"}</p>
        </div>
      </div>
      {live && (
        <p className="hint">
          Live model connected. Use fictional details only.
        </p>
      )}
      <div className="chat" ref={ref} role="log">
        <p>
          Hi Alex, I can help you find a payment or check your course access.
        </p>
        {log.map((m, i) => (
          <p key={i} className={m.startsWith(">") ? "mine" : ""}>
            {m.replace(/^>/, "")}
          </p>
        ))}
      </div>
      <div className="prompts">
        {["I paid but can’t access my course", "Check my case status"].map(
          (s) => (
            <button disabled={busy} key={s} onClick={() => report(s)}>
              {s}
            </button>
          ),
        )}
      </div>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void report(text);
        }}
      >
        {items.some((x) => x.paidAt) && (
          <select
            aria-label="Purchase for support"
            value={selected}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">All purchases</option>
            {items
              .filter((x) => x.paidAt)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.course}
                </option>
              ))}
          </select>
        )}
        <div className="compose">
          <input
            maxLength={400}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Message or reference"
            placeholder="Message or payment reference"
          />
          <div className="row">
            <label className="attach">
              <Paperclip size={15} />
              Sample receipt
              <input
                aria-label="Upload sample receipt"
                type="file"
                accept="image/png"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (f.size > 130000)
                    return setLog((prev) => [
                      ...prev,
                      "Use only a sample PNG from this session.",
                    ]);
                  const reader = new FileReader();
                  reader.onload = () =>
                    report(
                      "Check this receipt",
                      String(reader.result).split(",")[1],
                    );
                  reader.readAsDataURL(f);
                }}
              />
            </label>
            <button disabled={busy || !text.trim()} aria-label="Send">
              <ArrowUp size={17} />
            </button>
          </div>
        </div>
      </form>
    </aside>
  );
}
function Review({ p, send, busy }: { p: Item; send: Send; busy: boolean }) {
  const s = p.staff!,
    r = s.records,
    id = p.id;
  return (
    <article className="box">
      <div className="row">
        <small>
          {p.ticket || "Purchase"} · {p.course}
        </small>
        <Status p={p} />
      </div>
      <h2>{find(p).title}</h2>
      <p>
        {p.access
          ? p.history.at(-1)?.text || "Access verified."
          : p.state === "Escalated"
            ? "Recovery paused for manual follow-up."
            : s.diagnosis || "Checking whether the student received access."}
      </p>
      <div className="review">
        <section>
          <h3>Source records</h3>
          {Object.entries({
            Checkout: r.checkout.id.slice(0, 8) + " · " + r.checkout.student,
            Gateway: p.paymentStatus + " · " + money(r.payment!.cents) + " AUD",
            Commerce: r.order?.state ?? "No order",
            Enrolment: r.enrolled ? "Enrolled" : "Missing",
            "Course access": r.access ? "Granted" : "Unavailable",
          }).map(([k, v]) => (
            <div className="fact" key={k}>
              <span>{k}</span>
              <strong>{v}</strong>
            </div>
          ))}
          <details>
            <summary>Evidence & policy</summary>
            <p>
              Payment received at {time(p.paidAt!)} · {s.reports} student
              reports
            </p>
            <pre>{JSON.stringify(r, null, 2)}</pre>
            {Object.entries(policy).map(([k, v]) => (
              <p key={k}>
                <b>{k}</b> · {v}
              </p>
            ))}
          </details>
          <details>
            <summary>Technical trace ({s.trace.length})</summary>
            {s.logs.map((l, i) => (
              <p key={i}>
                {time(l.time)} · {l.text}
              </p>
            ))}
            {s.trace.map((t, i) => (
              <pre key={i}>{JSON.stringify(t, null, 2)}</pre>
            ))}
          </details>
        </section>
        <section>
          <h3>{p.access ? "Verified outcome" : "Recovery plan"}</h3>
          {p.access ? (
            <p>1 payment · 1 order · 1 enrolment</p>
          ) : (
            <ol className="plan">
              {s.actions?.map((a, i) => (
                <li key={i}>
                  {labels[a]}
                  {i < (s.job?.index || 0) && " ✓"}
                </li>
              ))}
            </ol>
          )}
          {s.job && <p>{s.job.note}</p>}
          {p.state === "Review" && (
            <>
              <button
                disabled={busy}
                onClick={() => send("approve", { id, version: s.version })}
              >
                <ShieldCheck size={17} />
                Approve complete plan
              </button>
              <details>
                <summary>Simulate an interruption</summary>
                <label>
                  Enrolment response
                  <select
                    defaultValue={s.fault}
                    aria-label="Enrolment response"
                    onChange={(e) =>
                      send("fault", { id, fault: e.target.value })
                    }
                  >
                    <option value="none">Normal</option>
                    <option value="lost">Lost after commit</option>
                    <option value="transient">Retry once</option>
                    <option value="down">Repeated outage</option>
                    <option value="unknown">Unknown outcome</option>
                  </select>
                </label>
                <div className="buttons">
                  <button
                    className="secondary"
                    onClick={() => send("event", { id, event: "success" })}
                  >
                    Delayed success
                  </button>
                  <button
                    className="secondary"
                    onClick={() => send("event", { id, event: "refund" })}
                  >
                    Refund
                  </button>
                  {!p.order && (
                    <button
                      className="secondary"
                      onClick={() => send("event", { id, event: "appeared" })}
                    >
                      Order arrives
                    </button>
                  )}
                </div>
              </details>
            </>
          )}
        </section>
      </div>
    </article>
  );
}
