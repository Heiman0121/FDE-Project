import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";
import type { Run } from "@northbank/contracts";
import { mkdirSync } from "node:fs";
type Row = { token: string; body: string };
type Query = (sql: string, args?: string[]) => Promise<Row[]>;
async function connect() {
  const url = process.env.DATABASE_URL;
  const pg = url ? postgres(url, { max: 6 }) : null;
  if (!pg)
    mkdirSync((process.env.NORTHBANK_ROOT || process.cwd()) + "/.data", {
      recursive: true,
    });
  const db = pg
    ? null
    : new PGlite(
        process.env.LOCAL_DB ||
          (process.env.NORTHBANK_ROOT || process.cwd()) + "/.data/sandbox",
      );
  const query: Query = async (sql, args = []) =>
    pg
      ? Array.from(await pg.unsafe<Row[]>(sql, args))
      : (await db!.query<Row>(sql, args)).rows;
  async function transaction<T>(fn: (q: Query) => Promise<T>): Promise<T> {
    if (pg)
      return (await pg.begin(async (tx) =>
        fn(async (sql, args = []) =>
          Array.from(await tx.unsafe<Row[]>(sql, args)),
        ),
      )) as T;
    return db!.transaction(async (tx) =>
      fn(async (sql, args = []) => (await tx.query<Row>(sql, args)).rows),
    );
  }
  await query(
    "CREATE TABLE IF NOT EXISTS runs(token text PRIMARY KEY, body text NOT NULL, expires bigint NOT NULL, pending boolean NOT NULL)",
  );
  return { query, transaction };
}
// Next may load multiple route bundles and reload modules in development.
// Keep one pool (or one embedded database) for the process, initialised on first use.
const runtime = globalThis as typeof globalThis & {
  northbankDb?: ReturnType<typeof connect>;
};
function database() {
  return (runtime.northbankDb ??= connect().catch((error) => {
    delete runtime.northbankDb;
    throw error;
  }));
}
export async function add(token: string, r: Run) {
  const { query } = await database();
  await query("INSERT INTO runs VALUES ($1,$2,$3,false)", [
    token,
    JSON.stringify(r),
    String(r.expires),
  ]);
}
export async function active() {
  const { query } = await database();
  const now = String(Date.now());
  await query("DELETE FROM runs WHERE expires <= $1", [now]);
  return (
    await query("SELECT token FROM runs WHERE pending AND expires > $1", [now])
  ).map((x) => x.token);
}
export async function read(token: string): Promise<Run | undefined> {
  const { query } = await database();
  const [row] = await query(
    "SELECT body FROM runs WHERE token=$1 AND expires>$2",
    [token, String(Date.now())],
  );
  return row && JSON.parse(row.body);
}
export async function lock<T>(token: string, fn: (r: Run) => T) {
  const { transaction } = await database();
  return transaction(async (q) => {
    const [row] = await q(
      "SELECT body FROM runs WHERE token=$1 AND expires>$2 FOR UPDATE",
      [token, String(Date.now())],
    );
    if (!row) return;
    const r: Run = JSON.parse(row.body);
    const out = fn(r);
    const body = JSON.stringify(r);
    if (body !== row.body) {
      const pending = r.items.some(
        (p) =>
          p.state === "Processing" ||
          p.state === "Investigating" ||
          p.job?.status === "running",
      );
      await q("UPDATE runs SET body=$1,expires=$2,pending=$3 WHERE token=$4", [
        body,
        String(r.expires),
        String(pending),
        token,
      ]);
    }
    return out;
  });
}
