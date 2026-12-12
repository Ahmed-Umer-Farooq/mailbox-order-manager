// src/worker/index.ts — the worker process: claims orders in a loop (CODE_RULES §6). `npm run worker`.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { processNextOrder } from "@/services/provisioning.service";

// Stored in order_events.actor_ref, VARCHAR(64).
const MAX_WORKER_ID_LENGTH = 64;

function createWorkerId(): string {
  const suffix = `-${process.pid}-${randomBytes(2).toString("hex")}`;
  return `${hostname().slice(0, MAX_WORKER_ID_LENGTH - suffix.length)}${suffix}`;
}

async function run(): Promise<void> {
  const { WORKER_POLL_MS } = getEnv();
  const workerId = createWorkerId();
  const stop = new AbortController();

  // `on`, not `once`: a repeated signal must not kill the process in the middle of a mailbox.
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      if (stop.signal.aborted) return;
      logger.info("worker stopping", { workerId, signal });
      stop.abort();
    });
  }

  logger.info("worker started", { workerId, pollMs: WORKER_POLL_MS });

  while (!stop.signal.aborted) {
    try {
      const outcome = await processNextOrder({ workerId, shouldStop: () => stop.signal.aborted });
      if (outcome !== "idle") logger.info("claim finished", { workerId, outcome });
      if (outcome === "processed") continue;
    } catch (error) {
      logger.error("worker iteration failed", {
        workerId,
        error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      });
    }

    // A stop signal aborts the sleep; that rejection is the only one `sleep` can produce here.
    await sleep(WORKER_POLL_MS, undefined, { signal: stop.signal }).catch((error: unknown) => {
      if (!stop.signal.aborted) throw error;
    });
  }

  logger.info("worker stopped", { workerId });
}

run().then(
  // Exit explicitly: idle database pool connections would otherwise keep the process alive.
  () => process.exit(0),
  (error: unknown) => {
    logger.error("worker crashed", { error: error instanceof Error ? error.message : String(error) });
    process.exit(1);
  },
);
