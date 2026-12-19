# Northbank · Course recovery

A student has a receipt and no course access. Which record is missing, and what can the university safely repair?

Northbank is a fictional short-course platform for demonstrating forward deployed engineering and applied AI. It models a breakdown across checkout, gateway, commerce, enrolment and course access. All data is synthetic. The running demo has no connections to a university, payment network or learning system.

![Student checkout](docs/catalog.png)

## Run locally

The built app uses Bun, Node, Rust and an embedded PostgreSQL database. The offline demo needs no accounts, API keys or Docker. The development machine used Bun 1.3.11, Node 26, Rust 1.94 and Python 3.13.

```sh
bun install --frozen-lockfile
bun run build
bun start
```

Open [Northbank on this computer](http://127.0.0.1:4317). An existing build only needs `bun start`. The default server listens on loopback. Run one process per embedded database. Use `bun run dev` for Next.js hot reload after the first build. Rebuild the Rust binary after editing the engine. Stop the production server before starting development against the same embedded database. Use `DATABASE_URL` to select a dedicated PostgreSQL database. The server creates a table named `runs`.

## Three-minute interview demo

1. Leave **Enrolment failed** selected. Choose **Enrol now** and **Simulate payment**. Point out that payment succeeds even though access is missing. The server stored a checkout snapshot before the payment.
2. Select **Get help** or wait 30 seconds. Open **Review as staff**. Explain why a paid order needs no new charge. Expand **Evidence & policy** and **Technical trace**.
3. Open **Simulate an interruption**, choose **Lost after commit** and approve the complete plan. During *Awaiting confirmation*, the simulated enrolment exists even though the original call timed out. Inspect the trace after verification. Return to **Student** and open the course.
4. Reset and repeat with **Missing order**. Download **Sample receipt**, upload that PNG through the assistant, or paste the displayed PAY reference. Verify the order rebuild and payment link are both listed before approval. For a shorter alternate ending, choose **Delayed success** during review. The stale proposal disappears without any recovery write.
5. In **Benchmarks**, filter for **missing** and open a missed trial. The conservative baseline escalates missing orders. Explain the evidence required before reconstructing one. The scripted comparison exercises the plumbing. Claims about model quality need paid evaluations.

**Suggested opening** — “I worked on the design of a university course purchase journey. I wanted to see how a support team could resolve a paid-but-not-enrolled case without asking a student to pay twice. This is an independent simulation of that problem.”

### Additional scenarios

| Checkout setting | What to inspect |
| --- | --- |
| Payment not linked | The existing order keeps its identifier. Only its payment state changes before enrolment. |
| Enrolment failed | A verified order already exists. Only enrolment and access verification are needed. |
| Missing order | Match the payment to a unique saved checkout. Try **Order arrives** to force a new review. |
| Successful purchase | The course opens immediately. No approval is needed. |

Try **Refund**, **Repeated outage** and **Unknown outcome** for staff escalation. Buy both same-price courses and ask a general question to exercise clarification. Use another private browser session to show isolation. **Reset** invalidates the old run and pending actions. The shared student and staff role switch is a simulation restricted to the visitor’s own run.

## Workspace layout

Run the Bun commands from the repository root.

| Directory | Responsibility |
| --- | --- |
| [apps/web](apps/web) | Next.js App Router, student and staff views, API and worker scheduling |
| [packages/contracts](packages/contracts) | Shared domain types, catalogue, policies and command schema |
| [packages/database](packages/database) | PostgreSQL or PGlite session storage and transactional updates |
| [services/investigator](services/investigator) | FastAPI tools, optional model adapters and benchmark results |
| [services/recovery](services/recovery) | Rust execution and idempotency checks |
| [infrastructure](infrastructure) | Multi-stage container build for Next.js and the Rust executable |

## How it works

![Boundaries](docs/boundaries.svg)

- **Next.js, React, TypeScript, Tailwind and TanStack Query** render the portals. The client refreshes the authorised snapshot every 1.5 seconds and after actions. The timeline persists across reloads. Chat history is local to the open view.
- **Next.js Route Handlers** derive student identity and amount from server state, serialise each run with a PostgreSQL row lock, and save approval and execution state together. The visitor gets an opaque HTTP-only cookie, and every change must include the current run identifier. The database holds a short-lived aggregate per isolated run. This design trades large-scale reporting for simple, auditable demo transactions.
- **Python, FastAPI and Pydantic** implement the optional read-only investigator. The model chooses the order of six scoped evidence tools. The service rejects incomplete evidence and unknown actions. Chat uses intent classification with replies grounded in the current case. Receipt extraction is limited to synthetic server-issued PNGs. Uploads must match one of this session’s sample files. A receipt can locate a payment but cannot establish eligibility.
- **Public playback** uses hand-authored, versioned responses selected against current records and log signatures. It makes no provider requests. These fixtures are stand-ins for captured provider responses. Unsupported evidence cannot produce an actionable recommendation.
- **Rust** owns execution. The API schedules a Rust process per transition, passes only the approved step state and stores the returned provider records, operation ledger and progress in one commit. The simulator represents one order, one gateway charge and one enrolment per checkout. Every operation is indexed by job and step. The complete remaining sequence must match verified records. One original attempt and at most two confirmed safe retries are allowed. Unknown outcomes escalate immediately.
- **TypeScript** preserves the first-stage execution implementation for comparison and rollback. Stop the server before switching with `ENGINE=ts bun start`. Use the same database. Only one implementation runs per server. No separate queue, vector store or external workflow scheduler is required.

The five [Route Handlers](apps/web/app/api) serve the portal on one origin. The [startup hook](apps/web/instrumentation.ts) schedules outstanding work when the Node.js process starts, including after a crash. Run this demo on a long-lived Node.js server with access to the Rust executable.

| HTTP request | Behaviour |
| --- | --- |
| POST /api/start | Resume or create the isolated sandbox session |
| GET /api/state | Return the current role’s view, or HTTP 204 when there is no active session |
| POST /api/command | Validate and apply a command against the current run |
| GET /api/receipts/[id] | Download the student’s sample receipt as a PNG |
| GET /api/benchmarks | Read published results in staff mode |

![Lost response handling](docs/timeout.svg)

The checkout, payment, enrolment and access records are simulated inside one transaction boundary. The lost-response scenario persists the provider effect and a pending acknowledgement, then verifies the effect on the next worker invocation. A real provider would need its own durable idempotency and reconciliation contract. No production integration is asserted.

## Verification

```sh
bun run check
INCLUDE_RUST=1 bun test tests/workflow.test.ts
(cd services/recovery && cargo fmt --check && cargo clippy -- -D warnings && cargo test)
(cd services/investigator && uv run --frozen pytest -q)
bun tests/integration.ts
REVERT=1 bun tests/integration.ts
bun tests/live.ts
bun run test:browser
bun run bench
```

Use Chrome locally. For bundled Chromium, run `bun run playwright install chromium` followed by `CI=1 bun run test:browser`. The integration scripts start disposable servers on ports 4357, 4362 and 8769. The browser suite uses 4325. Use a dedicated test database if supplying `DATABASE_URL`. The crash test terminates only its own test server after a simulated commit. `tests/live.ts` runs FastAPI with mocked provider transport, checks that public traffic caused zero calls, then disconnects the provider. It needs uv. The GitHub Actions workflow is included for a future repository.

See [operations and evaluation](docs/operations.md) for protected live mode, benchmarks, Docker and release checks.
