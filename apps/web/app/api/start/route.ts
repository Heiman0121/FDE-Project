import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { add, read } from "@northbank/database";
import { api, digest } from "@/server/http";
import { newRun } from "@/server/domain";
import { view } from "@/server/service";

export function POST(req: NextRequest) {
  return api(req, "start", async (token) => {
    const existing = await read(token);
    if (existing) return Response.json(view(existing));
    const key = randomBytes(32).toString("hex"),
      run = newRun();
    await add(digest(key), run);
    const response = NextResponse.json(view(run));
    response.cookies.set("sandbox", key, {
      httpOnly: true,
      secure: process.env.SECURE_COOKIE === "1",
      sameSite: "strict",
      path: "/",
    });
    return response;
  });
}
