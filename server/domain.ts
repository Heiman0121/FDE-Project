export const catalog = [
  {
    code: "DAT101",
    title: "Data Analytics Foundations",
    cents: 48000,
    intake: "12 Apr 2027",
    duration: "6 weeks",
  },
  {
    code: "UXD201",
    title: "Digital Product Design",
    cents: 48000,
    intake: "03 May 2027",
    duration: "4 weeks",
  },
] as const;
export const uid = () => crypto.randomUUID();
export type Scenario = "enrolment" | "pending" | "missing" | "healthy";
export type Action = "rebuild" | "link" | "enrol" | "verify";
export type Records = {
  checkout: {
    id: string;
    student: string;
    course: string;
    intake: string;
    cents: number;
    currency: string;
  };
  payment: null | {
    id: string;
    student: string;
    checkout: string;
    cents: number;
    currency: string;
    status: string;
  };
  order: null | {
    id: string;
    checkout: string;
    state: "paid" | "pending";
    payment: string | null;
  };
  eligible: boolean;
  enrolled: boolean;
  access: boolean;
  matches: number;
};
export type Trace = {
  tool: string;
  result: string;
  ms?: number;
  cost?: number | null;
  tokens?: number;
};
export type Proposal = {
  decision?: string;
  diagnosis: string;
  actions: Action[];
  sources: string[];
  trace: Trace[];
};
export type Job = {
  expected: Records;
  id: string;
  version: string;
  actions: Action[];
  index: number;
  attempt: number;
  waiting: boolean;
  ledger: Record<string, Action>;
  note: string;
  status: "running" | "done" | "blocked";
};
export type Event = { time: number; text: string };
export type Purchase = {
  id: string;
  records: Records;
  created: number;
  paidAt?: number;
  logs: Event[];
  history: Event[];
  reports: string[];
  ticket?: string;
  state:
    | "Checkout"
    | "Processing"
    | "Investigating"
    | "Review"
    | "Recovering"
    | "Awaiting confirmation"
    | "Escalated"
    | "Resolved";
  proposal?: Proposal;
  version?: string;
  snapshot?: string;
  job?: Job;
  lease?: number;
  trace: Trace[];
  fault: "none" | "lost" | "transient" | "down" | "unknown";
};
export type Run = {
  id: string;
  live: boolean;
  role: "student" | "staff";
  student: string;
  items: Purchase[];
  expires: number;
};
export const plans: Record<string, Action[]> = {
  missing: ["rebuild", "link", "enrol", "verify"],
  pending: ["link", "enrol", "verify"],
  paid: ["enrol", "verify"],
  healthy: [],
  escalate: [],
};
export function classify(r: Records) {
  const { payment: p, checkout: c, order: o } = r;
  if (
    !p ||
    p.checkout !== c.id ||
    p.student !== c.student ||
    p.cents !== c.cents ||
    p.currency !== c.currency ||
    p.status !== "confirmed" ||
    r.matches !== 1 ||
    !r.eligible ||
    (o &&
      (o.checkout !== c.id ||
        (o.state === "paid" ? o.payment !== p.id : o.payment !== null))) ||
    r.access !== r.enrolled ||
    (r.enrolled && o?.state !== "paid")
  )
    return "escalate";
  return r.access ? "healthy" : (o?.state ?? "missing");
}
export const policy = {
  R1: "Require a unique checkout, confirmed payment, matching student, amount and currency.",
  R2: "Restore only an absent order. Reuse the original payment. Never charge again.",
  R3: "Require a paid order and eligibility. Verify enrolment and course access before closure.",
};
export function newRun(live = false): Run {
  return {
    id: uid(),
    live,
    role: "student",
    student: "S-" + uid().slice(0, 8),
    items: [],
    expires: Date.now() + 3600000,
  };
}
export function checkout(run: Run, code: string) {
  const course = catalog.find((c) => c.code === code);
  if (!course || run.items.some((p) => p.records.checkout.course === code))
    throw Error("Select an available course.");
  const id = uid();
  const item: Purchase = {
    id,
    records: {
      checkout: {
        id,
        course: code,
        student: run.student,
        cents: course.cents,
        intake: course.intake,
        currency: "AUD",
      },
      order: null,
      payment: null,
      matches: 1,
      eligible: true,
      enrolled: false,
      access: false,
    },
    created: Date.now(),
    state: "Checkout",
    fault: "none",
    logs: [],
    history: [],
    trace: [],
    reports: [],
  };
  run.items.unshift(item);
  return item;
}
export function timeline(p: Purchase, text: string) {
  p.history.push({ time: Date.now(), text });
}
export function pay(p: Purchase, scenario: Scenario) {
  if (p.records.payment) return;
  const c = p.records.checkout;
  const payment = {
    id: "PAY-" + uid().replaceAll("-", "").slice(0, 10).toUpperCase(),
    checkout: c.id,
    cents: c.cents,
    currency: c.currency,
    student: c.student,
    status: "confirmed",
  };
  p.records.payment = payment;
  p.paidAt = Date.now();
  timeline(p, "Payment confirmed");
  if (scenario !== "missing")
    p.records.order = {
      id: "ORD-" + p.id.slice(0, 6).toUpperCase(),
      checkout: c.id,
      state: scenario === "pending" ? "pending" : "paid",
      payment: scenario === "pending" ? null : payment.id,
    };
  p.state = "Processing";
  if (scenario === "healthy") {
    p.records.access = p.records.enrolled = true;
    close(p, "Course access verified");
  }
  p.logs.push({
    time: Date.now(),
    text: {
      missing: "Order service timed out",
      pending: "Payment notification delivery delayed",
      enrolment: "Enrolment service unavailable",
      healthy: "Access granted",
    }[scenario],
  });
}
export function close(p: Purchase, text: string) {
  if (classify(p.records) !== "healthy") throw Error("Access not verified");
  if (p.state === "Resolved") return;
  p.state = "Resolved";
  p.version = undefined;
  timeline(p, text);
}
export function investigate(p: Purchase, report?: string) {
  if (report && p.reports.length < 12) p.reports.push(report);
  if (!p.paidAt || p.ticket || p.state === "Resolved") return;
  p.ticket = "REC-" + p.id.slice(0, 6).toUpperCase();
  p.state = "Investigating";
  timeline(p, "Investigation opened");
}
export function evidence(p: Purchase) {
  const { checkout, payment, order, access, enrolled, eligible, matches } =
    p.records;
  return {
    checkout: { ...checkout, matches },
    payment,
    order,
    enrolment: { eligible, enrolled, access },
    logs: p.logs,
    policy,
  };
}
export function escalate(p: Purchase, note: string) {
  p.version = undefined;
  p.state = "Escalated";
  p.trace.push({ tool: "guard", result: note });
  timeline(p, "Staff follow-up required");
}
export function review(p: Purchase, result: Proposal) {
  if (p.state !== "Investigating") return;
  p.proposal = result;
  p.trace.push(
    ...result.trace.map((t) => ({
      ...t,
      result: t.result
        .replace(/PAY-[0-9A-Z]{10}/g, "PAY-••••")
        .replace(/S-[a-f0-9]{8}/gi, "S-••••"),
    })),
  );
  const state = classify(p.records);
  if (state === "healthy") return close(p, "Delayed enrolment verified");
  if (
    state === "escalate" ||
    (result.decision && result.decision !== state) ||
    JSON.stringify(plans[state]) !== JSON.stringify(result.actions) ||
    !Object.keys(evidence(p)).every((k) => result.sources.includes(k))
  )
    return escalate(p, "Evidence or proposed actions did not pass validation");
  p.snapshot = JSON.stringify(p.records);
  p.version = uid();
  p.state = "Review";
  timeline(p, "Waiting for staff approval");
}
export function approve(p: Purchase, version: string) {
  if (p.job?.version === version) return p.job;
  if (
    p.state !== "Review" ||
    !p.proposal ||
    !version ||
    version !== p.version ||
    p.snapshot !== JSON.stringify(p.records) ||
    classify(p.records) === "healthy" ||
    classify(p.records) === "escalate"
  )
    return;
  p.job = {
    expected: structuredClone(p.records),
    id: uid(),
    version,
    actions: [...p.proposal.actions],
    index: 0,
    attempt: 0,
    ledger: {},
    waiting: false,
    note: "Approved",
    status: "running",
  };
  p.state = "Recovering";
  timeline(p, "Recovery approved");
  p.trace.push({ tool: "staff.approve", result: version });
  return p.job;
}
export function change(p: Purchase, event: "success" | "refund" | "appeared") {
  if (!p.paidAt || p.state === "Resolved") return;
  const r = p.records;
  if (event === "refund") r.payment!.status = "refunded";
  else if (classify(r) !== "escalate") {
    if (event === "appeared" && r.order) return;
    r.order = {
      id: r.order?.id ?? "ORD-" + p.id.slice(0, 6).toUpperCase(),
      checkout: p.id,
      state: "paid",
      payment: r.payment!.id,
    };
    if (event === "success") r.enrolled = r.access = true;
  }
  p.logs.push({ time: Date.now(), text: "External event " + event });
  if (p.job) {
    p.job.status = "blocked";
    p.job.note = "External update superseded this execution";
  }
  p.version = undefined;
  if (classify(r) === "healthy")
    return close(p, "Delayed success verified · no further action");
  if (classify(r) === "escalate" || p.job)
    return escalate(p, "Evidence changed. Prior approval withdrawn.");
  if (p.ticket) {
    p.state = "Investigating";
    p.proposal = undefined;
    p.lease = undefined;
    timeline(p, "Records changed · checking again");
  }
}
