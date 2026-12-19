# Operating the sandbox

## Offline mode

A default installation runs at [localhost](http://127.0.0.1:4317). Local PGlite files live under `.data/sandbox`. Set `DETECTION_SECONDS` to tune the 30-second investigation delay. The scheduler normally advances one step per run every 950 ms. Sessions expire after one hour. The API allows 240 requests, 60 commands and 15 starts per minute per bucket. Local requests share one bucket. For per-client limits set `TRUST_PROXY=1` only behind an ingress that overwrites `X-Real-IP` with the client address and blocks direct access to the application. Keep the default for direct local use. Counters are held in memory per Node.js process. The benchmark file is accessible only from the simulated staff session.

### Compose

Use a fresh project directory. Supply a stable random hexadecimal database password in a local untracked .env file. The two optional keys for the investigator and presenter should remain blank for offline operation. Run `docker compose up --build` with port 4317 free. The default configuration runs web and PostgreSQL. For protected mode configure the credentials below and run `docker compose --profile live up --build`. Stop with `docker compose down`. Database and budget volumes persist. Keep both services private behind the web tier.

## Protected live mode

Only run live mode if you intend to incur provider charges. Playback is the default for each new visitor. Never use private student data. The operator has to explicitly configure all of the following.

| Setting | Purpose |
| --- | --- |
| AGENT_KEY | Separate high-entropy secret shared only by server and investigator. Use at least 32 random bytes. |
| PRESENTER_KEY | Independent high-entropy presenter credential for Next.js. Generate separately. |
| PROVIDER | Select openai or anthropic. |
| OPENAI_API_KEY or ANTHROPIC_API_KEY | Provider key, available to the Python process. |
| OPENAI_MODEL or ANTHROPIC_MODEL | Explicit model ID supporting tool calls, image input and JSON responses. |
| Vendor-specific INPUT_USD_MTOK and OUTPUT_USD_MTOK | Set both rates per million tokens, with the matching uppercase provider prefix shown in .env.example. |
| DAILY_USD | Positive UTC daily reservation limit. Defaults to zero. |
| BUDGET_DB | Persistent SQLite path. Share the file between live CLI trials and the local agent when they should use one limit. |

Generate independent secrets locally, for example with `openssl rand -hex 32` for each. Do not commit them. With native services export the investigator settings in the Python terminal and only the two application keys in the Next.js terminal. Start Python from the project root with `cd services/investigator && uv run --frozen uvicorn agent:app --host 127.0.0.1 --port 8751 --no-access-log`. Restart Next.js. Open **Recorded responses**, enter the presenter credential and start a fresh session. **Reset** returns to playback. The key grants access to a new synthetic run only. Invalid responses, missing sources, unavailable providers and depleted budgets fail closed.

The client reserves the configured price for 32,000 input tokens and 750 output tokens per request before calling a provider. Reservations are retained on errors and timeouts. The app uses a conservative local estimate. Set hard account-side limits and verify current pricing before paid runs. A separate host or SQLite file has a separate limit. The mock transport checks do not validate account access, provider compatibility, actual performance or billing.

## Benchmark protocol

Run `bun run bench` after the Rust build to replace services/investigator/results.json atomically. Keep a copy of earlier results if you need their raw traces. The report saves the previous decision score per case and method for regression flags. Trials use 500 deterministic synthetic purchases across 20 templates, including healthy purchases, delayed or duplicate events, forged evidence, prompt injection, interrupted enrolment and conflicting records. Each method receives a fresh copy. Case numbers 000–399 are regression inputs and 400–499 are reserved for final comparisons. Both partitions share scenario templates, so the holdout measures new inputs within the same families. Treat this as an engineering test suite.

- Rules escalate missing orders. The independent playback uses an explicit scenario recording. The hybrid accepts resolved rule decisions and considers other cases with the second investigator. The reference answers are defined separately from the safety guard. Fault settings remain outside model tool results.
- The dashboard scores diagnosis and actions before review. It shows unsafe proposals, prevented errors, incorrect writes, final outcomes, completion, latency and cost separately. A separate injected duplicate probes both the review gate and the Rust engine. Open a trial to compare source records, expected and proposed actions, tools and execution results.
- Model evaluations run through the operator CLI. Configure the desired providers and limits in the shell, then set `PAID_TRIALS=yes` explicitly. Use `TRIALS=3 SPLIT=regression REPEATS=1 PAID_TRIALS=yes bun run bench` for a small paid smoke test. Unset unused model variables. The trial count selects a prefix before split filtering. Omit TRIALS for a full split. Increase REPEATS to test consistency. Each provider uses its own model name and the same prompt. Receipt cases send the same generated sample to each live method. The rules baseline uses fixture extraction. Any failed extraction or failed provider trial remains visible. Missing usage information means displayed cost may be incomplete.
- The offline set produced 425 correct decisions for the conservative baseline out of 500. It escalated 75 recoverable missing orders by design. Both scripted methods matched 500 fixture answers. Zero incorrect changes occurred across all 1,500 offline trials. This demonstrates the simulator’s behaviour. A model comparison, operational time saving or improvement in student outcomes would require independent live evidence.

## Release checklist

1. Select a hosting account, budget, region and domain. Validate both images and run the tests against a dedicated PostgreSQL database.
2. Publish only the web service behind HTTPS. Set SECURE_COOKIE=1 and preserve the original Host header. Keep the investigator and database private. Use a single web worker deployment until rate limits and scheduling are coordinated across replicas.
3. Set ingress limits, request timeouts and operator access controls. Keep provider secrets in a secret manager. Review model spend and failure rates. Isolate the live presenter deployment if exposing the playback app publicly.
4. Verify session isolation from two browsers, stale approval rejection after reset, budget refusal and zero live calls from anonymous playback. Rehearse the three failure cases and verify course access. Run at least one authorised provider smoke test with a sample receipt before advertising live AI.
5. Record the deployment URL and release revision only after successful verification. For rollback, stop new work, retain the database and switch to the previous tested version. Never run two engine versions on one database at the same time.
