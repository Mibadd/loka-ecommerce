import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export default function globalSetup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is not set (check .env)");

  // migrate reset is destructive: only ever run it against a *_test database.
  const dbName = new URL(url).pathname.replace(/^\//, "");
  if (!dbName.endsWith("_test")) {
    throw new Error(
      `Refusing to run prisma migrate reset: DATABASE_URL_TEST database "${dbName}" must end with "_test".`,
    );
  }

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
