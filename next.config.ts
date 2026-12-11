import type { NextConfig } from "next";

// Set BLOB_PUBLIC_HOST (e.g. abc123.public.blob.vercel-storage.com) to pin the image host for a real launch.
const blobHost = process.env.BLOB_PUBLIC_HOST?.trim() || "*.public.blob.vercel-storage.com";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: blobHost }],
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
