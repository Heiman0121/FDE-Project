import type { NextRequest } from "next/server";
import { read } from "@northbank/database";
import { api, problem } from "@/server/http";
import { receipt } from "@/server/service";

export const dynamic = "force-dynamic";
export function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return api(req, "read", async (token) => {
    const { id } = await context.params;
    const run = await read(token);
    const purchase = run?.items.find((item) => item.id === id);
    if (run?.role !== "student" || !purchase?.paidAt) return problem(404);
    const png = Buffer.from(await receipt(purchase), "base64");
    return new Response(png, {
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": 'attachment; filename="sample-receipt.png"',
      },
    });
  });
}
