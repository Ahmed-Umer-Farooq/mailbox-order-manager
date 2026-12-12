import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Stop `next dev` from writing instruction files for AI agents (AGENTS.md) into the repo root.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
