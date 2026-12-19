// The scheduler must resume outstanding work even if no browser reconnects.
export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { startWorker } = await import("./server/runner");
    startWorker();
  }
}
