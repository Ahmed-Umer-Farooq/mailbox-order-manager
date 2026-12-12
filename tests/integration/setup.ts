// tests/integration/setup.ts — Vitest globalSetup for the integration project (CODE_RULES §13).
// Sets the test env vars, then prepares the TEST database. It only ever targets a local host.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

/** TEST_DATABASE_URL from the shell, else from .env (read into a private object, not process.env). */
function readTestDatabaseUrl(): string | undefined {
  const fromFile: Record<string, string> = {};
  config({ path: `${repoRoot}.env`, processEnv: fromFile, quiet: true });
  return process.env.TEST_DATABASE_URL ?? fromFile.TEST_DATABASE_URL;
}

/** Returns the URL only when it points at this machine. Messages never include the URL (password). */
function requireLocalTestDatabaseUrl(): string {
  const value = readTestDatabaseUrl();
  if (!value) throw new Error("TEST_DATABASE_URL is not set; refusing to run integration tests.");
  if (!URL.canParse(value)) throw new Error("TEST_DATABASE_URL is not a valid URL.");

  const url = new URL(value);
  // pg lets ?host= / ?hostaddr= override the host in the URL, so those are refused too.
  const overridesHost = url.searchParams.has("host") || url.searchParams.has("hostaddr");
  if (!LOCAL_HOSTS.has(url.hostname) || overridesHost) {
    throw new Error(
      "Refusing to reset the test database: TEST_DATABASE_URL must point at localhost or 127.0.0.1.",
    );
  }
  return value;
}

export default function setup(): void {
  const databaseUrl = requireLocalTestDatabaseUrl();

  // Test workers start after globalSetup and inherit these, so they never see the dev database.
  Object.assign(process.env, {
    DATABASE_URL: databaseUrl,
    DIRECT_URL: databaseUrl,
    SESSION_SECRET: "test-only-session-secret-0123456789abcdef",
    APP_ORIGIN: "http://localhost:3000",
    WORKER_POLL_MS: "20",
    WORKER_LEASE_SECONDS: "30",
    WORKER_MAX_ATTEMPTS: "3",
    MOCK_PROVIDER_MIN_MS: "0",
    MOCK_PROVIDER_MAX_MS: "5",
    MOCK_PROVIDER_FAILURE_RATE: "0",
  });

  // Prisma 7 reset applies the migrations and does not run the seed. It reads DIRECT_URL.
  const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
  // TEST_DB_SKIP_RESET=1 keeps existing data and only applies pending migrations. Tests create
  // their own users and keys, so they do not depend on an empty database.
  const command =
    process.env.TEST_DB_SKIP_RESET === "1" ? ["deploy"] : ["reset", "--force"];
  execFileSync(process.execPath, [prismaCli, "migrate", ...command], {
    cwd: repoRoot,
    stdio: "inherit",
  });
}
