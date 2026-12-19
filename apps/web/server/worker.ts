import { resolve } from "node:path";
import {
  classify,
  close,
  escalate,
  plans,
  timeline,
  type Purchase,
  type Job,
  type Records,
} from "./domain";
import { spawnSync } from "node:child_process";
export type Input = {
  records: Records;
  job: Job;
  fault: Purchase["fault"];
  version: string;
};
export function tsStep(input: Input) {
  const { records: r, job: j, fault } = input;
  const state = classify(r),
    action = j.actions[j.index],
    key = j.id + "-" + j.index;
  function stop(reason: string) {
    j.status = "blocked";
    j.note = reason;
    return input;
  }
  if (
    JSON.stringify(r) !== JSON.stringify(j.expected) ||
    !input.version ||
    j.version !== input.version ||
    state === "escalate"
  )
    return stop("Approval or evidence changed");
  if (j.waiting) {
    if (fault === "unknown") return stop("Provider outcome uncertain");
    j.waiting = false;
    if (j.ledger[key] === action && r.enrolled) {
      j.index++;
      j.attempt = 0;
      j.note = "Existing enrolment confirmed after timeout";
      return input;
    }
    if (j.attempt >= 3) return stop("Retry limit reached");
  }
  if (state === "healthy") {
    j.status = "done";
    j.note = "Course access verified";
    j.index = j.actions.length;
    return input;
  }
  if (
    JSON.stringify(j.actions.slice(j.index)) !== JSON.stringify(plans[state]) ||
    j.ledger[key]
  )
    return stop("Unexpected workflow state");
  j.attempt++;
  if (action === "rebuild")
    r.order = {
      id: "ORD-" + r.checkout.id.slice(0, 6).toUpperCase(),
      state: "pending",
      payment: null,
      checkout: r.checkout.id,
    };
  if (action === "link") {
    r.order!.payment = r.payment!.id;
    r.order!.state = "paid";
  }
  if (action === "enrol") {
    if (
      fault === "down" ||
      fault === "unknown" ||
      (fault === "transient" && j.attempt === 1)
    ) {
      j.waiting = true;
      j.note = "Awaiting confirmation";
      return input;
    }
    r.access = r.enrolled = true;
  }
  j.ledger[key] = action;
  j.expected = structuredClone(r);
  if (action === "enrol" && fault === "lost") {
    j.waiting = true;
    j.note = "Awaiting confirmation";
    return input;
  }
  j.note = action + " confirmed";
  j.index++;
  j.attempt = 0;
  return input;
}
export function rustStep(input: Input): Input {
  // Cargo and Docker supply this executable separately from the web bundle.
  const result = spawnSync(
    /* turbopackIgnore: true */ process.env.ENGINE_PATH ||
      resolve(
        process.env.NORTHBANK_ROOT || process.cwd(),
        "services/recovery/target/debug/recovery",
      ),
    [],
    {
      input: JSON.stringify(input),
      encoding: "utf8",
      timeout: 3000,
      env: { NODE_ENV: "production" },
    },
  );
  if (result.status !== 0) throw Error("Rust worker unavailable");
  return JSON.parse(result.stdout);
}
export function advance(
  p: Purchase,
  engine = process.env.ENGINE === "ts" ? tsStep : rustStep,
) {
  if (p.job?.status !== "running" || !p.version) return;
  const input = {
    records: p.records,
    version: p.version,
    job: p.job,
    fault: p.fault,
  };
  const start = performance.now(),
    key = p.job.id + "-" + p.job.index;
  const { records, job } = engine(input);
  p.job = job;
  p.records = records;
  p.trace.push({
    tool: "recovery." + key,
    result: job.note,
    ms: Math.round(performance.now() - start),
  });
  if (job.status === "blocked") return escalate(p, job.note);
  if (job.status === "done") return close(p, job.note);
  p.state = job.waiting ? "Awaiting confirmation" : "Recovering";
  timeline(
    p,
    (
      {
        "rebuild confirmed": "Order restored",
        "link confirmed": "Payment linked",
        "enrol confirmed": "Enrolment confirmed",
      } as Record<string, string>
    )[job.note] || job.note,
  );
}
