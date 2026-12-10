// Point all Prisma usage in integration tests at the test database.
if (!process.env.DATABASE_URL_TEST) {
  throw new Error("DATABASE_URL_TEST is not set (check .env)");
}
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;

/**
 * Truncate every table (CASCADE). Task 2 extends this with `seedDatabase(prisma)`.
 * `@/lib/prisma` is imported lazily so this file loads before Task 2 creates it.
 */
export async function resetDb(): Promise<void> {
  // @ts-expect-error src/lib/prisma.ts is created in Task 2
  const { prisma } = await import("@/lib/prisma");
  const tables: { tablename: string }[] = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}
