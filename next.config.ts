import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Stops `next dev` from writing AGENTS.md into the repo root.
  agentRules: false,
};

export default nextConfig;
