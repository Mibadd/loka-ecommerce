import { execSync } from "node:child_process";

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

  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
}
