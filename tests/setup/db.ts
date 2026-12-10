// Point all Prisma usage in integration tests at the test database.
if (!process.env.DATABASE_URL_TEST) {
  throw new Error("DATABASE_URL_TEST is not set (check .env)");
}
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;

/**
 * Truncate every table (CASCADE), reset payment_seq, then reseed the catalog.
 * `@/lib/prisma` is imported lazily so DATABASE_URL (set above) is in place first.
 */
export async function resetDb(): Promise<void> {
  const { prisma } = await import("@/lib/prisma");
  const tables: { tablename: string }[] = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length > 0) {
    const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  }
  await prisma.$executeRawUnsafe("ALTER SEQUENCE payment_seq RESTART WITH 1");
  const { seedDatabase } = await import("../../prisma/seed-lib");
  await seedDatabase(prisma);
}
