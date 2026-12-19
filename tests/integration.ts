// Run against an isolated database. Simulate a hard crash after provider commit.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { View } from "../apps/web/server/service";
const dir = mkdtempSync(join(tmpdir(), "course-test-"));
const url = "http://127.0.0.1:4357/api";
function boot(engine = "rust") {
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
        PORT: "4357",
        DETECTION_SECONDS: "1",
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
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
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
let proc = boot();
async function crash() {
  proc.kill("SIGKILL");
  await proc.exited;
}
try {
  await ready();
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
  await Bun.sleep(910);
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
  proc = boot(process.env.REVERT === "1" ? "ts" : "rust");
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
  console.log(
    "PASS isolation, timed detection, approval race, hard restart, stale plans and reset",
  );
} finally {
  await crash();
  rmSync(dir, { recursive: true, force: true });
}
