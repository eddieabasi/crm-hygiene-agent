import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@hubspot/api-client",
    "@notionhq/client",
    "@slack/web-api",
    "@langchain/langgraph",
    "@langchain/langgraph-checkpoint-postgres",
    "@langchain/core",
    "pino",
    "postgres",
    "pg",
    "bcryptjs",
  ],
  poweredByHeader: false,
};

export default nextConfig;
