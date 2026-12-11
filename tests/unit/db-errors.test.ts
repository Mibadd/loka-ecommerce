import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { mapCheckoutTxError } from "@/lib/db-errors";

const known = (code: string, meta?: Record<string, unknown>) =>
  Object.assign(new Error(`prisma ${code}`), { name: "PrismaClientKnownRequestError", code, meta, clientVersion: "6" });

function expectApp(e: unknown, code: string, status: number) {
  expect(e).toBeInstanceOf(AppError);
  expect((e as AppError).code).toBe(code);
  expect((e as AppError).status).toBe(status);
}

describe("mapCheckoutTxError", () => {
  it("maps transaction timeouts and write conflicts to CHECKOUT_BUSY 503", () => {
    for (const e of [known("P2028"), known("P2034")]) {
      const mapped = mapCheckoutTxError(e);
      expectApp(mapped, "CHECKOUT_BUSY", 503);
      expect((mapped as AppError).message).toBe("Sedang ramai, silakan coba lagi");
    }
  });

  it("maps raw-query deadlocks and serialization failures (P2010) to CHECKOUT_BUSY", () => {
    expectApp(mapCheckoutTxError(known("P2010", { code: "40P01" })), "CHECKOUT_BUSY", 503);
    expectApp(mapCheckoutTxError(known("P2010", { code: "40001" })), "CHECKOUT_BUSY", 503);
  });

  it("maps CHECK violations (23514) to OUT_OF_STOCK 409", () => {
    expectApp(mapCheckoutTxError(known("P2010", { code: "23514" })), "OUT_OF_STOCK", 409);
    const unknown = Object.assign(
      new Error('db_error: PostgresError { code: "23514", message: "new row violates check constraint" }'),
      { name: "PrismaClientUnknownRequestError" },
    );
    expectApp(mapCheckoutTxError(unknown), "OUT_OF_STOCK", 409);
  });

  it("maps unknown-request deadlocks to CHECKOUT_BUSY", () => {
    const e = Object.assign(new Error('PostgresError { code: "40P01", message: "deadlock detected" }'), {
      name: "PrismaClientUnknownRequestError",
    });
    expectApp(mapCheckoutTxError(e), "CHECKOUT_BUSY", 503);
  });

  it("passes AppErrors and unrelated errors through unchanged", () => {
    const app = new AppError("EMPTY", "x", 400);
    expect(mapCheckoutTxError(app)).toBe(app);
    const other = known("P2002");
    expect(mapCheckoutTxError(other)).toBe(other);
    const p2010 = known("P2010", { code: "42601" });
    expect(mapCheckoutTxError(p2010)).toBe(p2010);
    const plain = new Error("boom 23514");
    expect(mapCheckoutTxError(plain)).toBe(plain);
    expect(mapCheckoutTxError("str")).toBe("str");
  });
});
