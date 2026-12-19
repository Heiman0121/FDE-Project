// Run against an isolated database. Simulate a hard crash after provider commit.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { View } from "../apps/web/server/service";
const dir = mkdtempSync(join(tmpdir(), "course-test-"));
const url = "http://127.0.0.1:4357/api";
function boot(engine: string, detectionSeconds: number) {
  return Bun.spawn(
    [
      "node",
      "node_modules/next/dist/bin/next",
      "start",
      "apps/web",
      "-H",
      "127.0.0.1",
      "-p",
      "4357",
    ],
    {
      env: {
        ...process.env,
        NORTHBANK_ROOT: process.cwd(),
        LOCAL_DB: dir,
        TRUST_PROXY: "0",
        PORT: "4357",
        DETECTION_SECONDS: String(detectionSeconds),
        TICK_MS: "420",
        ENGINE: engine,
        PRESENTER_KEY: "",
        AGENT_KEY: "",
      },
      stdout: "inherit",
      stderr: "inherit",
    },
  );
}
async function until<T>(fn: () => Promise<T>, check: (v: T) => boolean) {
  for (let i = 0; i < 200; i++) {
    const v = await fn();
    if (check(v)) return v;
    await Bun.sleep(65);
  }
  throw Error("Timed out");
}
async function ready() {
  await until(
    async () =>
      fetch(url + "/state")
        .then((x) => x.status)
        .catch(() => 0),
    (s) => s === 204,
  );
}
async function client() {
  const headers = { "Content-Type": "application/json", "X-Sandbox": "1" };
  const response = await fetch(url + "/start", {
    method: "POST",
    headers,
    body: "{}",
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  const issued = response.headers.get("set-cookie")!;
  assert.match(issued, /HttpOnly/i);
  assert.match(issued, /SameSite=strict/i);
  const cookie = issued.split(";")[0];
  const { run } = (await response.json()) as View;
  const get = async (path = "/state") =>
    fetch(url + path, { headers: { cookie } });
  const read = async () => (await (await get()).json()) as View;
  const post = async (kind: string, data = {}, expected = 200) => {
    const res = await fetch(url + "/command", {
      method: "POST",
      headers: { ...headers, cookie },
      body: JSON.stringify({ run, kind, ...data }),
    });
    assert.equal(res.status, expected, kind);
    return (await res.json()) as View & { answer: string };
  };
  const buy = async (scenario: string, course = "DAT101") => {
    const { id } = (await post("checkout", { course })).items[0];
    await Promise.all([
      post("pay", { id, scenario }),
      post("pay", { id, scenario }),
    ]);
    return id;
  };
  return { post, read, buy, get };
}
// The first scenario is a student report. Keep the automatic detector outside
// this phase so a slow first PNG render cannot pre-empt the receipt prompt.
let proc = boot("rust", 3600);
async function crash() {
  proc.kill("SIGKILL");
  await proc.exited;
}
try {
  await ready();
  const headers = { "Content-Type": "application/json", "X-Sandbox": "1" };
  async function reject(
    body: string,
    status: number,
    extra: Record<string, string> = {},
  ) {
    const response = await fetch(url + "/command", {
      method: "POST",
      headers: { ...headers, ...extra },
      body,
    });
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control")!, /no-store/);
  }
  await reject("{}", 403, { Origin: "https://unrelated.example" });
  await reject("{}", 403, { "X-Sandbox": "0" });
  await reject("{}", 403, { "Content-Type": "text/plain" });
  await reject("{", 400);
  await reject("{}", 400);
  await reject(JSON.stringify({ image: "x".repeat(205000) }), 413);
  await reject(JSON.stringify({ run: "invalid", kind: "reset" }), 401);
  const a = await client(),
    b = await client();
  const id = await a.buy("missing");
  assert.equal((await b.get("/receipts/" + id)).status, 404);
  assert.equal((await b.get("/benchmarks")).status, 403);
  await b.post("pay", { id, scenario: "healthy" }, 409);
  await b.post("live", { key: "fake" }, 409);
  await a.post("report", { id, image: "forged" }, 409);
  const p = (await a.read()).items[0];
  assert.equal(p.staff, undefined);
  assert.match(
    (await a.post("report", { id, text: "help" })).answer,
    /reference/,
  );
  await a.post("approve", { id, version: "invalid" }, 409);
  assert.equal(p.ticket, undefined);
  await Promise.all(
    Array.from({ length: 4 }, () => a.post("report", { ref: p.payment })),
  );
  await a.post("role", { role: "staff" });
  const item = (await until(a.read, (v) => v.items[0].state === "Review"))
    .items[0];
  assert.equal(
    item.history.filter((x) => x.text === "Investigation opened").length,
    1,
  );
  const version = item.staff!.version!;
  await a.post("fault", { id, fault: "lost" });
  const approvals = await Promise.all([
    a.post("approve", { id, version }),
    a.post("approve", { id, version }),
  ]);
  assert.equal(
    approvals[0].items[0].staff?.job?.id,
    approvals[1].items[0].staff?.job?.id,
  );
  await until(a.read, (r) => r.items[0].state === "Awaiting confirmation");
  await crash();
  // After restart, exercise automatic detection immediately, without sleeping.
  proc = boot(process.env.REVERT === "1" ? "ts" : "rust", 0);
  await ready();
  const final = (await until(a.read, (r) => r.items[0].state === "Resolved"))
    .items[0];
  assert.deepEqual(Object.values(final.staff!.job!.ledger), [
    "rebuild",
    "link",
    "enrol",
  ]);
  assert(final.staff?.trace.some((t) => t.result.includes("after timeout")));
  await a.post("role", { role: "student" });
  assert.equal((await a.read()).items[0].staff, undefined);
  assert((await a.post("report", { id })).answer.includes("verified"));
  const second = await b.buy("pending");
  await b.buy("enrolment", "UXD201");
  assert.match((await b.post("report", { text: "I paid" })).answer, /Select/);
  await b.post("role", { role: "staff" });
  const auto = (
    await until(b.read, (v) => v.items.every((x) => x.state === "Review"))
  ).items.find((x) => x.id === second)!;
  const existingTicket = auto.ticket;
  assert.ok(existingTicket);
  await b.post("role", { role: "student" });
  const followup = await b.post("report", { id: second, text: "Check status" });
  assert.equal(
    followup.items.find((x) => x.id === second)?.ticket,
    existingTicket,
  );
  assert.ok(followup.answer.includes(existingTicket));
  await b.post("role", { role: "staff" });
  await b.post("event", { id: second, event: "success" });
  await b.post("approve", { id: second, version: auto.staff!.version }, 409);
  assert.equal(
    (await b.read()).items.find((x) => x.id === second)?.staff?.job,
    undefined,
  );
  const other = (await b.read()).items[0];
  await b.post("approve", { id: other.id, version: other.staff!.version });
  await b.post("reset");
  await b.post("approve", { id: other.id, version: other.staff!.version }, 409);
  await b.post("event", { id: other.id, event: "success" }, 409);
  assert.equal((await b.read()).items.length, 0);
  // A fresh process has a fresh counter. Forged forwarding headers cannot
  // expand the local quota when no trusted reverse proxy was configured.
  for (let attempt = 1; attempt <= 16; attempt++) {
    const start = await fetch(url + "/start", {
      method: "POST",
      headers: { ...headers, "x-real-ip": "192.0.2." + attempt },
      body: "{}",
    });
    assert.equal(start.status, attempt === 16 ? 429 : 200);
    if (attempt === 16) assert.ok(Number(start.headers.get("retry-after")) > 0);
  }
  console.log(
    "PASS request guards, throttling, isolation, timed detection, approval race, hard restart, stale plans and reset",
  );
} finally {
  await crash();
  rmSync(dir, { recursive: true, force: true });
}
