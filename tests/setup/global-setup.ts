import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export default function globalSetup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is not set (check .env)");

  const schema = path.resolve(__dirname, "../../prisma/schema.prisma");
  if (!existsSync(schema)) {
    // Prisma schema arrives in Task 2; nothing to migrate yet.
    return;
  }

  execSync("npx prisma migrate reset --force --skip-seed", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
}
