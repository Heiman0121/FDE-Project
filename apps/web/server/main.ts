import { request } from "@northbank/contracts/command";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { parseCookie } from "cookie";
import { randomBytes, createHash } from "node:crypto";
import { resolve } from "node:path";
import { newRun } from "./domain";
import { view, command, prepareReport, receipt } from "./service";
import { read, add, lock } from "@northbank/database";
import { startWorker } from "./runner";
const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy":
      "default-src 'self'; img-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  });
  next();
});
const token = (req: express.Request) =>
  createHash("sha256")
    .update(parseCookie(req.headers.cookie || "").sandbox || "")
    .digest("hex");
app.use(
  "/api",
  rateLimit({ windowMs: 60000, limit: 240 }),
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      req.method === "POST" &&
      (!req.is("application/json") ||
        req.headers["x-sandbox"] !== "1" ||
        (req.headers.origin &&
          new URL(req.headers.origin).host !== req.headers.host))
    )
      return res.sendStatus(403);
    next();
  },
  express.json({ limit: "200kb" }),
);
app.get("/api/state", async (req, res) => {
  const r = await read(token(req));
  if (!r) return res.status(204).end();
  res.json(view(r));
});
app.post(
  "/api/start",
  rateLimit({ windowMs: 60000, limit: 15 }),
  async (req, res) => {
    const existing = await read(token(req));
    if (existing) return res.json(view(existing));
    const key = randomBytes(32).toString("hex"),
      r = newRun();
    await add(createHash("sha256").update(key).digest("hex"), r);
    res
      .cookie("sandbox", key, {
        httpOnly: true,
        secure: process.env.SECURE_COOKIE === "1",
        sameSite: "strict",
        path: "/",
      })
      .json(view(r));
  },
);
app.get("/api/receipts/:id", async (req, res) => {
  const r = await read(token(req)),
    p = r?.items.find((x) => x.id === req.params.id);
  if (!p?.paidAt || r?.role !== "student") return res.sendStatus(404);
  res
    .type("png")
    .attachment("sample-receipt.png")
    .send(Buffer.from(await receipt(p), "base64"));
});
app.post(
  "/api/command",
  rateLimit({ windowMs: 60000, limit: 60 }),
  async (req, res) => {
    const c = request.safeParse(req.body);
    if (!c.success) return res.sendStatus(400);
    const key = token(req);
    const r = await read(key);
    if (!r) return res.sendStatus(401);
    try {
      const intent = await prepareReport(r, c.data);
      const out = await lock(key, (run) => {
        const answer = command(run, c.data, intent);
        return { answer, ...view(run) };
      });
      if (!out) return res.sendStatus(401);
      res.json(out);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      res.status(409).json({
        error:
          /^(Use a sample|Invalid access|Select an available|This plan|Reference mismatch|Receipt could|Staff review)/.test(
            message,
          )
            ? message
            : "Request unavailable. Refresh your session and try again.",
      });
    }
  },
);
app.get("/api/benchmarks", async (req, res) => {
  if ((await read(token(req)))?.role !== "staff") return res.sendStatus(403);
  res.sendFile(resolve("services/investigator/results.json"));
});
app.use("/api", (_req, res) => res.sendStatus(404));
app.use(express.static("apps/web/out"));
app.use(
  (
    _err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    res.status(400).json({ error: "Request unavailable" });
  },
);
app.listen(
  Number(process.env.PORT || 4317),
  process.env.HOST || "127.0.0.1",
  () =>
    console.log("Course recovery listening on " + (process.env.PORT || 4317)),
);
void startWorker();
