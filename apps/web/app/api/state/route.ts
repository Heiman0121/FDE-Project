import type { NextRequest } from "next/server";
import { read } from "@northbank/database";
import { api } from "@/server/http";
import { view } from "@/server/service";

export const dynamic = "force-dynamic";
export function GET(req: NextRequest) {
  return api(req, "read", async (token) => {
    const run = await read(token);
    return run ? Response.json(view(run)) : new Response(null, { status: 204 });
  });
}
