import "dotenv/config";
import { defineConfig, env } from "prisma/config";

// Prisma 7: connection URLs live here, not in schema.prisma.
// CLI (migrate, seed) uses DIRECT_URL. The app uses the pooled DATABASE_URL
// through @prisma/adapter-pg (see src/lib/db.ts).
export default defineConfig({
  schema: "config/prisma/schema.prisma",
  migrations: {
    path: "config/prisma/migrations",
    seed: "tsx config/prisma/seed.ts",
  },
  datasource: {
    url: env("DIRECT_URL"),
  },
});
