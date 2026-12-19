export const catalog = [
  {
    code: "DAT101",
    title: "Data Analytics Foundations",
    cents: 48000,
    intake: "12 Apr 2027",
    duration: "6 weeks",
  },
  {
    code: "UXD201",
    title: "Digital Product Design",
    cents: 48000,
    intake: "03 May 2027",
    duration: "4 weeks",
  },
] as const;
export type Scenario = "enrolment" | "pending" | "missing" | "healthy";
export type Action = "rebuild" | "link" | "enrol" | "verify";
export type Records = {
  checkout: {
    id: string;
    student: string;
    course: string;
    intake: string;
    cents: number;
    currency: string;
  };
  payment: null | {
    id: string;
    student: string;
    checkout: string;
    cents: number;
    currency: string;
    status: string;
  };
  order: null | {
    id: string;
    checkout: string;
    state: "paid" | "pending";
    payment: string | null;
  };
  eligible: boolean;
  enrolled: boolean;
  access: boolean;
  matches: number;
};
export type Trace = {
  tool: string;
  result: string;
  ms?: number;
  cost?: number | null;
  tokens?: number;
};
export type Proposal = {
  decision?: string;
  diagnosis: string;
  actions: Action[];
  sources: string[];
  trace: Trace[];
};
export type Job = {
  expected: Records;
  id: string;
  version: string;
  actions: Action[];
  index: number;
  attempt: number;
  waiting: boolean;
  ledger: Record<string, Action>;
  note: string;
  status: "running" | "done" | "blocked";
};
export type Event = { time: number; text: string };
export type Purchase = {
  id: string;
  records: Records;
  created: number;
  paidAt?: number;
  logs: Event[];
  history: Event[];
  reports: string[];
  ticket?: string;
  state:
    | "Checkout"
    | "Processing"
    | "Investigating"
    | "Review"
    | "Recovering"
    | "Awaiting confirmation"
    | "Escalated"
    | "Resolved";
  proposal?: Proposal;
  version?: string;
  snapshot?: string;
  job?: Job;
  lease?: number;
  trace: Trace[];
  fault: "none" | "lost" | "transient" | "down" | "unknown";
};
export type Run = {
  id: string;
  live: boolean;
  role: "student" | "staff";
  student: string;
  items: Purchase[];
  expires: number;
};
export const policy = {
  R1: "Require a unique checkout, confirmed payment, matching student, amount and currency.",
  R2: "Restore only an absent order. Reuse the original payment. Never charge again.",
  R3: "Require a paid order and eligibility. Verify enrolment and course access before closure.",
};
