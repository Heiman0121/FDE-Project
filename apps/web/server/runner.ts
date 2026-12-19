import { active, lock } from "@northbank/database";
import { escalate, investigate, review, type Purchase } from "./domain";
import { advance } from "./worker";
import { livePlan } from "./live";
import { replay } from "./recordings";
import { wait } from "./timing";
async function complete(token: string, id: string, item: Purchase) {
  const result = await livePlan(item).catch(() => null);
  await lock(token, (r) => {
    const p = r.items.find((x) => x.id === item.id);
    if (
      r.id !== id ||
      !r.live ||
      !p ||
      p.state !== "Investigating" ||
      p.lease !== item.lease ||
      JSON.stringify(p.records) !== JSON.stringify(item.records)
    )
      return;
    if (result) review(p, result);
    else escalate(p, "Live investigation unavailable. No action taken.");
  });
}
async function tick() {
  for (const token of await active()) {
    const tasks = await lock(token, (r) => {
      const queue: { id: string; item: Purchase }[] = [];
      for (const p of r.items) {
        if (
          p.paidAt &&
          p.state === "Processing" &&
          Date.now() - p.paidAt >= wait
        )
          investigate(p);
        if (p.state === "Investigating") {
          if (!r.live) review(p, replay(p));
          else if (!p.lease || Date.now() > p.lease) {
            p.lease = Date.now() + 75000;
            queue.push({ id: r.id, item: structuredClone(p) });
          }
        } else if (p.job?.status === "running") advance(p);
      }
      return queue;
    }).catch(() => {
      console.error("Worker transition failed. Progress preserved.");
    });
    for (const t of tasks || [])
      void complete(token, t.id, t.item).catch(() =>
        console.error("Investigation interrupted"),
      );
  }
}
// Start once per long-running Next.js process, including during dev reloads.
const runtime = globalThis as typeof globalThis & { northbankWorker?: boolean };
export function startWorker() {
  if (runtime.northbankWorker) return;
  runtime.northbankWorker = true;
  void schedule();
}
async function schedule() {
  try {
    await tick();
  } catch {
    console.error("Worker storage unavailable");
  }
  setTimeout(schedule, Number(process.env.TICK_MS || 950));
}
