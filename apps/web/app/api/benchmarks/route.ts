import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { NextRequest } from "next/server";
import { read } from "@northbank/database";
import { api, problem } from "@/server/http";

export const dynamic = "force-dynamic";
export function GET(req: NextRequest) {
  return api(req, "read", async (token) => {
    if ((await read(token))?.role !== "staff") return problem(403);
    const path = resolve(
      process.env.NORTHBANK_ROOT || process.cwd(),
      "services/investigator/results.json",
    );
    return new Response(await readFile(path), {
      headers: { "Content-Type": "application/json" },
    });
  });
}
