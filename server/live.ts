import { z } from "zod";
import type { Purchase } from "./domain";
import { evidence } from "./domain";
export const enabled = !!(
  process.env.PRESENTER_KEY &&
  process.env.PRESENTER_KEY.length >= 24 &&
  process.env.AGENT_KEY &&
  process.env.AGENT_KEY.length >= 24
);
export async function agent(route: string, body: unknown) {
  if (!enabled) throw Error("Live mode unavailable");
  const result = await fetch(
    (process.env.AGENT_URL || "http://127.0.0.1:8751") + "/" + route,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + process.env.AGENT_KEY,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(65000),
    },
  );
  if (!result.ok) throw Error("Investigation service unavailable");
  return await result.json();
}
export async function livePlan(p: Purchase) {
  return z
    .object({
      decision: z.enum(["paid", "pending", "missing", "escalate", "healthy"]),
      diagnosis: z.string().max(600),
      actions: z.array(z.enum(["rebuild", "link", "enrol", "verify"])).max(4),
      sources: z.array(z.string()),
      trace: z.array(
        z.object({
          tool: z.string(),
          result: z.string(),
          ms: z.number().optional(),
          tokens: z.number().optional(),
          cost: z.number().nullable().optional(),
        }),
      ),
    })
    .parse(
      await agent("investigate", { records: evidence(p), reports: p.reports }),
    );
}
