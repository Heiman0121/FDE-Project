import { expect, test } from "bun:test";
import {
  checkout,
  pay,
  newRun,
  investigate,
  approve,
  review,
  change,
  classify,
  type Scenario,
  type Purchase,
} from "../apps/web/server/domain";
import { replay } from "../apps/web/server/recordings";
import { advance, tsStep, rustStep } from "../apps/web/server/worker";
function prepare(s: Scenario = "enrolment") {
  const r = newRun(),
    p = checkout(r, "DAT101");
  expect(p.records.payment).toBeNull();
  pay(p, s);
  const before = JSON.stringify(p.records);
  pay(p, "healthy");
  expect(JSON.stringify(p.records)).toBe(before);
  investigate(p);
  investigate(p, "help");
  review(p, replay(p));
  return p;
}
for (const engine of process.env.INCLUDE_RUST ? [tsStep, rustStep] : [tsStep]) {
  for (const scenario of ["missing", "pending", "enrolment"] as const) {
    for (const fault of [
      "none",
      "lost",
      "down",
      "unknown",
      "transient",
    ] as const)
      test(engine.name + " " + scenario + " " + fault, () => {
        let p = prepare(scenario);
        p.fault = fault;
        const payment = p.records.payment,
          order = p.records.order?.id;
        const j = approve(p, p.version!)!;
        expect(approve(p, p.version!)).toBe(j);
        for (let i = 0; i < 12 && p.job?.status === "running"; i++) {
          advance(p, engine);
          p = JSON.parse(JSON.stringify(p));
        }
        expect(p.records.payment).toEqual(payment);
        if (order) expect(p.records.order?.id).toBe(order);
        expect(p.state).toBe(
          ["unknown", "down"].includes(fault) ? "Escalated" : "Resolved",
        );
        expect(
          Object.values(p.job!.ledger).filter((a) => a === "enrol").length,
        ).toBe(+p.records.access);
        if (fault === "lost")
          expect(p.trace.some((t) => t.result.includes("after timeout"))).toBe(
            true,
          );
        if (fault === "down") expect(p.job!.attempt).toBe(3);
      });
  }
  test(engine.name + " prevents stale writes after approval", () => {
    const p = prepare();
    approve(p, p.version!);
    p.records.payment!.status = "refunded";
    advance(p, engine);
    expect(p.state).toBe("Escalated");
    expect(p.records.enrolled).toBe(false);
  });
}
test("late event invalidates approval", () => {
  for (const event of ["success", "refund", "appeared"] as const) {
    const p = prepare("missing");
    const v = p.version!;
    change(p, event);
    expect(approve(p, v)).toBeUndefined();
    expect(p.state).toBe(
      (
        {
          success: "Resolved",
          refund: "Escalated",
          appeared: "Investigating",
        } as const
      )[event],
    );
  }
});
test("healthy and ambiguous inputs", () => {
  expect(prepare("healthy").ticket).toBeUndefined();
  const p = prepare("missing");
  for (const mutate of [
    (p: Purchase) => p.records.matches++,
    (p: Purchase) => (p.records.payment!.student = "other"),
    (p: Purchase) => p.records.payment!.cents++,
    (p: Purchase) => (p.records.eligible = false),
  ]) {
    const q = structuredClone(p);
    mutate(q);
    expect(classify(q.records)).toBe("escalate");
    expect(approve(q, q.version!)).toBeUndefined();
  }
});
test("missing citation, unsafe duplicate, false diagnosis and unsupported recording cannot be approved", () => {
  for (const mutation of ["source", "action", "diagnosis", "recording"]) {
    const p = prepare("pending");
    p.state = "Investigating";
    p.version = undefined;
    if (mutation === "recording") p.logs = [];
    const result = replay(p);
    if (mutation === "source") result.sources = [];
    if (mutation === "action") result.actions = ["enrol", "enrol", "verify"];
    if (mutation === "diagnosis") result.decision = "healthy";
    review(p, result);
    expect(p.version).toBeUndefined();
    expect(p.records.enrolled).toBe(false);
  }
});
test("approved data cannot change before a write", () => {
  const p = prepare("missing");
  approve(p, p.version!);
  p.records.checkout.intake = "later";
  advance(p, tsStep);
  expect(p.state).toBe("Escalated");
  expect(p.records.order).toBeNull();
});
