import { z } from "zod";
export const request = z
  .object({
    run: z.string(),
    id: z.string().optional(),
    kind: z.enum([
      "reset",
      "role",
      "checkout",
      "pay",
      "report",
      "approve",
      "event",
      "fault",
      "live",
    ]),
    key: z.string().max(200).optional(),
    role: z.enum(["student", "staff"]).optional(),
    version: z.string().optional(),
    course: z.string().optional(),
    scenario: z.enum(["pending", "enrolment", "missing", "healthy"]).optional(),
    event: z.enum(["success", "refund", "appeared"]).optional(),
    fault: z.enum(["lost", "down", "transient", "unknown", "none"]).optional(),
    text: z.string().max(400).optional(),
    ref: z.string().max(50).optional(),
    image: z.string().max(180000).optional(),
  })
  .strict();
export type Command = z.infer<typeof request>;
