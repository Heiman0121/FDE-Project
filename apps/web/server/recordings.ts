import {
  classify,
  evidence,
  plans,
  type Purchase,
  type Proposal,
} from "./domain";
const recordings = {
  paid: "Payment and order agree. The enrolment service did not grant course access.",
  pending:
    "The gateway confirmed payment. The order still awaits its payment update.",
  missing:
    "The gateway confirms payment against a saved checkout. No commerce order exists.",
  escalate: "The records conflict. Manual investigation is required.",
  healthy: "Enrolment and access already verified.",
};
const signature = {
  paid: "Enrolment service unavailable",
  missing: "Order service timed out",
  pending: "Payment notification delivery delayed",
};
export function replay(p: Purchase): Proposal {
  const state = classify(p.records),
    data = evidence(p);
  const supported =
    state === "healthy" ||
    state === "escalate" ||
    data.logs.some((l) => l.text === signature[state]) ||
    (state === "paid" &&
      data.logs.some((l) => l.text === "External event appeared"));
  const sources = Object.keys(data);
  return {
    diagnosis: supported
      ? recordings[state]
      : "No matching recording. Inspect the current records.",
    actions: supported ? plans[state] : [],
    sources,
    trace: [
      { tool: "replay.v1", result: supported ? state : "unavailable", cost: 0 },
      ...Object.entries(data).map(([tool, v]) => ({
        tool,
        result: JSON.stringify(v),
      })),
    ],
  };
}
