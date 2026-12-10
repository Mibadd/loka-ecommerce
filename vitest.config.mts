import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import path from "node:path";

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  "server-only": path.resolve(import.meta.dirname, "tests/setup/empty-module.ts"),
};

export default defineConfig(({ mode }) => {
  // Load all .env vars (not only VITE_-prefixed) so DATABASE_URL_TEST is available.
  Object.assign(process.env, { ...loadEnv(mode, process.cwd(), ""), ...process.env });

  return {
    resolve: { alias },
    test: {
      passWithNoTests: true,
      projects: [
        {
          resolve: { alias },
          test: {
            name: "unit",
            include: ["tests/unit/**/*.test.ts"],
            environment: "node",
          },
        },
        {
          resolve: { alias },
          test: {
            name: "integration",
            include: ["tests/integration/**/*.test.ts"],
            environment: "node",
            fileParallelism: false,
            globalSetup: ["tests/setup/global-setup.ts"],
            setupFiles: ["tests/setup/db.ts"],
            testTimeout: 30000,
            hookTimeout: 60000,
          },
        },
      ],
    },
  };
});
