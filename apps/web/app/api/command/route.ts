import type { NextRequest } from "next/server";
import { request } from "@northbank/contracts/command";
import { lock, read } from "@northbank/database";
import { api, problem } from "@/server/http";
import { command, prepareReport, view } from "@/server/service";

export function POST(req: NextRequest) {
  return api(req, "command", async (token, body) => {
    const c = request.safeParse(body);
    if (!c.success) return problem(400);
    const snapshot = await read(token);
    if (!snapshot) return problem(401);
    try {
      // Provider requests stay outside the row lock. Check the run again inside command.
      const intent = await prepareReport(snapshot, c.data);
      const result = await lock(token, (run) => {
        const answer = command(run, c.data, intent);
        return { answer, ...view(run) };
      });
      return result ? Response.json(result) : problem(401);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      return problem(
        409,
        /^(Use a sample|Invalid access|Select an available|This plan|Reference mismatch|Receipt could|Staff review)/.test(
          message,
        )
          ? message
          : "Request unavailable. Refresh your session and try again.",
      );
    }
  });
}
