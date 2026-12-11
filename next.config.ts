import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  webpack: (config, { dev }) => {
    if (dev) {
      // Browser-automation output (Playwright MCP) is written into the project
      // root; watching it makes every console line trigger a rebuild loop.
      const ignored = config.watchOptions?.ignored;
      const base: string[] = Array.isArray(ignored)
        ? ignored.filter((v: unknown): v is string => typeof v === "string")
        : typeof ignored === "string"
          ? [ignored]
          : ["**/node_modules/**", "**/.git/**", "**/.next/**"];
      config.watchOptions = {
        ...config.watchOptions,
        ignored: [...base, "**/.playwright-mcp/**", "**/coverage/**", "**/public/uploads/**"],
      };
    }
    return config;
  },
};

export default nextConfig;
