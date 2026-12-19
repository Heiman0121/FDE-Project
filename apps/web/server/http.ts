import { createHash } from "node:crypto";
import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";

const limits = () => ({
  all: new RateLimiterMemory({ points: 240, duration: 60 }),
  start: new RateLimiterMemory({ points: 15, duration: 60 }),
  command: new RateLimiterMemory({ points: 60, duration: 60 }),
});
const runtime = globalThis as typeof globalThis & {
  northbankLimits?: ReturnType<typeof limits>;
};
const quota = (runtime.northbankLimits ??= limits());
export const digest = (raw: string) =>
  createHash("sha256").update(raw).digest("hex");
export const problem = (status: number, error = "Request unavailable") =>
  Response.json({ error }, { status });

function client(req: NextRequest) {
  // Only honour an address overwritten by a trusted ingress. Local clients share a bucket.
  const address =
    process.env.TRUST_PROXY === "1" ? req.headers.get("x-real-ip") : null;
  return address && isIP(address) ? address : "local";
}
function validPost(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && URL.parse(origin)?.host !== req.headers.get("host"))
    return false;
  return (
    req.headers.get("x-sandbox") === "1" &&
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ===
      "application/json"
  );
}
const maxBytes = 200 * 1024;
async function body(req: NextRequest): Promise<unknown> {
  if (Number(req.headers.get("content-length")) > maxBytes)
    throw new RangeError();
  if (!req.body) return undefined;
  const reader = req.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new RangeError();
    }
    chunks.push(value);
  }
  return size ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined;
}
export async function api(
  req: NextRequest,
  scope: "read" | "start" | "command",
  handler: (token: string, payload: unknown) => Promise<Response>,
) {
  try {
    const key = client(req);
    await quota.all.consume(key);
    let payload: unknown;
    if (scope !== "read") {
      if (!validPost(req)) return problem(403);
      await quota[scope].consume(key);
      try {
        payload = await body(req);
      } catch (err) {
        return problem(err instanceof RangeError ? 413 : 400);
      }
    }
    return await handler(
      digest(req.cookies.get("sandbox")?.value ?? ""),
      payload,
    );
  } catch (err) {
    if (err instanceof RateLimiterRes) {
      return Response.json(
        { error: "Request limit reached. Try again shortly." },
        {
          status: 429,
          headers: {
            "Retry-After": String(
              Math.max(1, Math.ceil(err.msBeforeNext / 1000)),
            ),
          },
        },
      );
    }
    console.error(
      "Sandbox request failed",
      req.nextUrl.pathname.split("/")[2],
      err instanceof Error ? err.name : "unknown",
    );
    return problem(503);
  }
}
