// Exercise the real protected FastAPI application with provider transport stubbed.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { View } from "../apps/web/server/service";
const shared = randomUUID(),
  presenter = randomUUID();
const env = {
  ...process.env,
  NORTHBANK_ROOT: process.cwd(),
  AGENT_KEY: shared,
  PRESENTER_KEY: presenter,
  AGENT_URL: "http://127.0.0.1:8769",
  DATABASE_URL: "",
  LOCAL_DB: "memory://",
  TICK_MS: "200",
  DETECTION_SECONDS: "5",
  PORT: "4362",
};
const api = Bun.spawn(
  [
    "node",
    "node_modules/next/dist/bin/next",
    "start",
    "apps/web",
    "-H",
    "127.0.0.1",
    "-p",
    "4362",
  ],
  {
    env,
    stdout: "inherit",
    stderr: "inherit",
  },
);
const model = Bun.spawn(
  ["uv", "run", "--frozen", "python", "../../tests/fake_provider.py"],
  { env, cwd: "services/investigator", stdout: "inherit", stderr: "inherit" },
);
const url = "http://127.0.0.1:4362/api";
async function wait(fn: () => Promise<boolean>) {
  for (let i = 0; i < 150; i++) {
    if (await fn().catch(() => false)) return;
    await Bun.sleep(100);
  }
  throw Error("Service did not become ready");
}
try {
  await wait(async () => (await fetch(env.AGENT_URL + "/stats")).ok);
  await wait(async () => (await fetch(url + "/state")).status === 204);
  const headers = { "X-Sandbox": "1", "Content-Type": "application/json" };
  const response = await fetch(url + "/start", {
    method: "POST",
    headers,
    body: "{}",
  });
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
  let state = (await response.json()) as View;
  const get = async () =>
    (state = (await (
      await fetch(url + "/state", { headers: { cookie } })
    ).json()) as View);
  const post = async (kind: string, data = {}, code = 200) => {
    const res = await fetch(url + "/command", {
      method: "POST",
      headers: { ...headers, cookie },
      body: JSON.stringify({ run: state.run, kind, ...data }),
    });
    assert.equal(res.status, code);
    if (code === 200) state = (await res.json()) as View;
  };
  async function buy() {
    await post("checkout", { course: "DAT101" });
    const id = state.items[0].id;
    await post("pay", { id, scenario: "enrolment" });
    await post("report", { id, text: "I paid but have no access" });
    await wait(async () =>
      ["Review", "Escalated"].includes((await get()).items[0].state),
    );
  }
  await buy();
  await post("role", { role: "staff" });
  await post("live", { key: "invalid" }, 409);
  assert.equal(await (await fetch(env.AGENT_URL + "/stats")).text(), "0");
  await post("live", { key: presenter });
  await buy();
  assert.equal(state.items[0].state, "Review");
  assert.equal(state.items[0].staff === undefined, true);
  await post("role", { role: "staff" });
  assert(state.items[0].staff?.trace.some((t) => t.tool === "openai"));
  await post("approve", {
    id: state.items[0].id,
    version: state.items[0].staff?.version,
  });
  await wait(async () => !!(await get()).items[0].access);
  assert.equal(await (await fetch(env.AGENT_URL + "/stats")).text(), "3");
  await post("live", { key: presenter });
  model.kill();
  await model.exited;
  await post("checkout", { course: "DAT101" });
  await post("pay", { id: state.items[0].id, scenario: "enrolment" });
  await wait(async () => (await get()).items[0].state === "Escalated");
  assert(!state.items[0].access);
  console.log(
    "PASS zero public model calls, protected live investigation, approval, outage without fallback",
  );
} finally {
  api.kill();
  model.kill();
  await Promise.all([api.exited, model.exited]);
}
