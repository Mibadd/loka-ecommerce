import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export default function globalSetup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is not set (check .env)");

  // Only ever touch a *_test database. `migrate deploy` is non-destructive; per-test
  // isolation is handled by resetDb() (TRUNCATE + reseed).
  const dbName = new URL(url).pathname.replace(/^\//, "");
  if (!dbName.endsWith("_test")) {
    throw new Error(
      `Refusing to run prisma migrate deploy: DATABASE_URL_TEST database "${dbName}" must end with "_test".`,
    );
  }

  const schema = path.resolve(__dirname, "../../prisma/schema.prisma");
  if (!existsSync(schema)) {
    // Prisma schema arrives in Task 2; nothing to migrate yet.
    return;
  }

  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
}
