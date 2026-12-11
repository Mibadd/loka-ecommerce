import { AppError } from "@/lib/errors";

const BUSY_PRISMA = new Set(["P2028", "P2034"]); // transaction/pool timeout, write conflict or deadlock
const BUSY_SQLSTATE = new Set(["40P01", "40001"]); // deadlock_detected, serialization_failure
const CHECK_VIOLATION = "23514";

const busy = () => new AppError("CHECKOUT_BUSY", "Sedang ramai, silakan coba lagi", 503);
const outOfStock = () => new AppError("OUT_OF_STOCK", "Stok tidak mencukupi untuk beberapa produk", 409);

/**
 * Translate database failures from the checkout transaction into user-facing errors.
 * Duck-typed on the Prisma error shape so it works on any copy of the client classes.
 * Anything not recognised (including AppError) is returned unchanged.
 */
export function mapCheckoutTxError(e: unknown): unknown {
  if (e instanceof AppError || !(e instanceof Error)) return e;
  const err = e as Error & { code?: unknown; meta?: { code?: unknown } };

  if (err.name === "PrismaClientKnownRequestError" && typeof err.code === "string") {
    if (BUSY_PRISMA.has(err.code)) return busy();
    if (err.code === "P2010") {
      const sqlState = typeof err.meta?.code === "string" ? err.meta.code : "";
      if (BUSY_SQLSTATE.has(sqlState)) return busy();
      if (sqlState === CHECK_VIOLATION) return outOfStock();
    }
    return e;
  }

  // Model queries surface some Postgres errors only through the message text.
  if (err.name === "PrismaClientUnknownRequestError") {
    const m = /code: "([0-9A-Z]{5})"/.exec(err.message);
    if (m && BUSY_SQLSTATE.has(m[1])) return busy();
    if (m?.[1] === CHECK_VIOLATION || err.message.includes("violates check constraint")) return outOfStock();
  }
  return e;
}
