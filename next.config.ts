import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // TypeScript 5.x supports the compiler API. Using it avoids the separate
  // `tsc --showConfig` process, whose output may be unavailable in sandboxed
  // and some CI environments.
  experimental: {
    useTypeScriptCli: false,
  },
};

export default nextConfig;
