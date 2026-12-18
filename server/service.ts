import sharp from "sharp";
import { z } from "zod";
import { timingSafeEqual } from "node:crypto";
import { agent, enabled } from "./live";
import {
  approve,
  change,
  checkout,
  investigate,
  newRun,
  pay,
  type Run,
  type Purchase,
} from "./domain";
import { wait } from "./runner";
export function view(r: Run) {
  return {
    run: r.id,
    role: r.role,
    live: r.live,
    available: enabled,
    wait,
    items: r.items.map((p) => {
      const { id, records, history, paidAt, state, ticket } = p;
      return {
        id,
        history,
        state,
        ticket,
        paidAt,
        course: records.checkout.course,
        payment: records.payment?.id,
        paymentStatus: records.payment?.status,
        order: records.order?.id,
        access: records.access && state === "Resolved",
        staff:
          r.role === "staff"
            ? {
                fault: p.fault,
                records,
                trace: p.trace,
                logs: p.logs,
                version: p.version,
                diagnosis: p.proposal?.diagnosis,
                actions: p.proposal?.actions,
                job: p.job,
                reports: p.reports.length,
              }
            : undefined,
      };
    }),
  };
}
export type View = ReturnType<typeof view>;
export async function receipt(p: Purchase) {
  if (!p.records.payment) throw Error("No receipt");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="340"><rect width="100%" height="100%" fill="#f3f6fc"/><g font-family="sans-serif" fill="#17274a" font-size="26"><text x="40" y="70">Northbank University · Sample receipt</text><text x="40" y="142">' +
    p.records.payment.id +
    '</text><text x="40" y="190">AUD ' +
    (p.records.payment.cents / 100).toFixed(2) +
    '</text><text x="40" y="275">Simulation only · No money transferred</text></g></svg>';
  return (await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64");
}
export const request = z
  .object({
    run: z.string(),
    id: z.string().optional(),
    kind: z.enum([
      "reset",
      "role",
      "checkout",
      "pay",
      "report",
      "approve",
      "event",
      "fault",
      "live",
    ]),
    key: z.string().max(200).optional(),
    role: z.enum(["student", "staff"]).optional(),
    version: z.string().optional(),
    course: z.string().optional(),
    scenario: z.enum(["pending", "enrolment", "missing", "healthy"]).optional(),
    event: z.enum(["success", "refund", "appeared"]).optional(),
    fault: z.enum(["lost", "down", "transient", "unknown", "none"]).optional(),
    text: z.string().max(400).optional(),
    ref: z.string().max(50).optional(),
    image: z.string().max(180000).optional(),
  })
  .strict();
type Command = z.infer<typeof request>;
export async function prepareReport(r: Run, c: Command) {
  if (r.role !== "student" || c.kind !== "report" || r.id !== c.run) return;
  if (c.image !== undefined) {
    const candidates = r.items.filter((p) => p.paidAt);
    const matched = (
      await Promise.all(
        candidates.map(async (p) =>
          (await receipt(p)) === c.image ? p : null,
        ),
      )
    ).find(Boolean);
    if (!matched) throw Error("Use a sample receipt from this session.");
    const payment = matched.records.payment!;
    if (c.ref && c.ref !== payment.id) throw Error("Reference mismatch");
    if (r.live) {
      const parsed = z
        .object({
          reference: z.string(),
          cents: z.number(),
          currency: z.string(),
        })
        .parse(await agent("receipt", { image: c.image }));
      if (
        parsed.reference !== payment.id ||
        parsed.cents !== payment.cents ||
        parsed.currency !== payment.currency
      )
        throw Error("Receipt could not be verified");
    }
    c.ref = payment.id;
  }
  if (r.live && c.text && !c.image) {
    const result = z
      .object({
        intent: z.enum(["status", "help", "clarify"]),
        course: z.string().nullable(),
      })
      .parse(
        await agent("chat", {
          message: c.text,
          items: r.items.map((p) => ({
            course: p.records.checkout.course,
            state: p.state,
          })),
        }),
      );
    if (
      !c.id &&
      !c.ref &&
      result.course &&
      c.text.toUpperCase().includes(result.course)
    )
      c.course = result.course;
    return result.intent;
  }
}
export function command(r: Run, c: Command, intent?: string): string {
  if (c.run !== r.id) throw Error("Session changed");
  if (c.kind === "reset" || c.kind === "live") {
    if (c.kind === "live") {
      const expected = Buffer.from(process.env.PRESENTER_KEY || ""),
        actual = Buffer.from(c.key || "");
      if (
        !enabled ||
        actual.length !== expected.length ||
        !timingSafeEqual(actual, expected)
      )
        throw Error("Invalid access key");
    }
    Object.assign(r, newRun(c.kind === "live"));
    return "";
  }
  if (c.kind === "role" && c.role) {
    r.role = c.role;
    return "";
  }
  if (c.kind === "checkout" && c.course && r.role === "student") {
    checkout(r, c.course);
    return "";
  }
  const p = r.items.find((x) => x.id === c.id);
  if (c.kind === "report" && r.role === "student") {
    const ref = (c.ref || c.text?.match(/PAY-[A-Z0-9-]+/i)?.[0] || "")
      .trim()
      .toUpperCase();
    const items = r.items.filter(
      (x) =>
        x.paidAt &&
        (!c.id || x.id === c.id) &&
        (!ref || x.records.payment?.id === ref) &&
        (!c.course || x.records.checkout.course === c.course) &&
        x.records.payment?.student === r.student,
    );
    if (!r.items.some((x) => x.paidAt))
      return "There are no payments in your session yet. Choose a course to start a simulated checkout.";
    if (items.length !== 1 || intent === "clarify")
      return "Select a purchase or supply its exact payment reference or sample receipt.";
    const item = items[0];
    if (!item.records.order && !ref && !item.ticket)
      return "Please enter your payment reference or attach the sample receipt so I can locate the missing order.";
    if (item.state === "Resolved")
      return "Your course access has been verified. Open the course from your purchases.";
    if (
      !item.ticket &&
      (intent === "status" ||
        (!r.live && c.text?.toLowerCase().includes("status")))
    )
      return "Your payment is recorded. Enrolment is still processing.";
    if (
      !c.id &&
      !ref &&
      !r.live &&
      c.text &&
      !/access|paid|course|enrol|pay|missing|help|order|problem|lost|fail|status|update|case|check|receipt|charged/i.test(
        c.text,
      )
    )
      return "Try a sample question or provide a payment reference. This sandbox supports course purchase issues.";
    investigate(
      item,
      [
        c.image
          ? "Receipt matched"
          : ref
            ? "Reference matched"
            : "Student enquiry",
        c.text || "",
      ].join(" · "),
    );
    return (
      item.ticket +
      " · " +
      item.state +
      ". " +
      (item.history.at(-1)?.text || "") +
      ". You do not need to pay again."
    );
  }
  if (!p) throw Error("Unknown purchase");
  if (c.kind === "pay" && c.scenario && r.role === "student") {
    pay(p, c.scenario);
    return "";
  }
  if (r.role !== "staff") throw Error("Staff review required");
  if (c.kind === "event" && c.event) {
    change(p, c.event);
    return "";
  }
  if (c.kind === "fault" && c.fault && p.state === "Review") {
    p.fault = c.fault;
    return "";
  }
  if (c.kind === "approve" && c.version && approve(p, c.version)) return "";
  throw Error("This plan is no longer current.");
}
