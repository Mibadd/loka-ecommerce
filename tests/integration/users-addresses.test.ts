import bcrypt from "bcryptjs";
import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../setup/db";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { registerUser, updateProfile } from "@/lib/users";
import { createAddress, deleteAddress, listAddresses, updateAddress } from "@/lib/addresses";

const addr = (over: Record<string, unknown> = {}) => ({
  label: "Rumah",
  recipientName: "Budi",
  phone: "081234567890",
  province: "Jawa Barat",
  city: "Bandung",
  district: "Coblong",
  postalCode: "40132",
  fullAddress: "Jl. Dago No. 1",
  ...over,
});

describe("registerUser", () => {
  beforeEach(resetDb);

  it("creates a BUYER with a bcrypt hash", async () => {
    const { id } = await registerUser({ fullName: "Siti Aminah", email: "Siti@Example.com", password: "rahasia123" });
    const u = await prisma.user.findUniqueOrThrow({ where: { id } });
    expect(u.role).toBe("BUYER");
    expect(u.email).toBe("siti@example.com");
    expect(u.passwordHash).not.toBe("rahasia123");
    expect(await bcrypt.compare("rahasia123", u.passwordHash!)).toBe(true);
  });

  it("rejects duplicate email with EMAIL_TAKEN", async () => {
    await expect(
      registerUser({ fullName: "Dup", email: "buyer@loka.id", password: "rahasia123" }),
    ).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
    await expect(
      registerUser({ fullName: "Dup", email: "buyer@loka.id", password: "rahasia123" }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("rejects short password", async () => {
    await expect(registerUser({ fullName: "Siti", email: "a@b.id", password: "short" })).rejects.toBeInstanceOf(ZodError);
  });
});

describe("addresses", () => {
  let userId: string;
  beforeEach(async () => {
    await resetDb();
    const u = await registerUser({ fullName: "Siti Aminah", email: "siti@example.com", password: "rahasia123" });
    userId = u.id;
  });

  it("rejects a bad phone with ZodError", async () => {
    await expect(createAddress(userId, addr({ phone: "12345" }))).rejects.toBeInstanceOf(ZodError);
  });

  it("rejects unknown province and bad postal code", async () => {
    await expect(createAddress(userId, addr({ province: "Atlantis" }))).rejects.toBeInstanceOf(ZodError);
    await expect(createAddress(userId, addr({ postalCode: "123" }))).rejects.toBeInstanceOf(ZodError);
  });

  it("makes the first address default", async () => {
    const a = await createAddress(userId, addr());
    expect(a.isDefault).toBe(true);
  });

  it("keeps exactly one default when a second is created as default", async () => {
    await createAddress(userId, addr());
    const b = await createAddress(userId, addr({ label: "Kantor", isDefault: true }));
    const list = await listAddresses(userId);
    expect(list.filter((x) => x.isDefault)).toHaveLength(1);
    expect(list[0].id).toBe(b.id);
  });

  it("promotes the remaining address when the default is deleted", async () => {
    const a = await createAddress(userId, addr());
    const b = await createAddress(userId, addr({ label: "Kantor" }));
    expect(b.isDefault).toBe(false);
    await deleteAddress(userId, a.id);
    const list = await listAddresses(userId);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(b.id);
    expect(list[0].isDefault).toBe(true);
  });

  it("promotes the newest remaining address when the default is deleted", async () => {
    const a = await createAddress(userId, addr());
    await createAddress(userId, addr({ label: "Kantor" }));
    const c = await createAddress(userId, addr({ label: "Kos" }));
    await deleteAddress(userId, a.id);
    const list = await listAddresses(userId);
    expect(list.find((x) => x.isDefault)!.id).toBe(c.id);
    expect(list.filter((x) => x.isDefault)).toHaveLength(1);
  });

  it("supports a partial update that only sets isDefault", async () => {
    const a = await createAddress(userId, addr());
    const b = await createAddress(userId, addr({ label: "Kantor" }));
    await updateAddress(userId, b.id, { isDefault: true });
    const list = await listAddresses(userId);
    expect(list.find((x) => x.id === a.id)!.isDefault).toBe(false);
    expect(list.find((x) => x.id === b.id)!.isDefault).toBe(true);
  });

  it("returns NOT_FOUND for another user's address", async () => {
    const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "buyer@loka.id" } });
    const theirs = (await listAddresses(buyer.id))[0];
    await expect(updateAddress(userId, theirs.id, { label: "x" })).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(deleteAddress(userId, theirs.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("updateProfile", () => {
  let userId: string;
  beforeEach(async () => {
    await resetDb();
    userId = (await registerUser({ fullName: "Siti Aminah", email: "siti@example.com", password: "rahasia123" })).id;
  });

  it("updates name and phone", async () => {
    const u = await updateProfile(userId, { fullName: "  Siti A  ", phone: "081234567890" });
    expect(u).toMatchObject({ fullName: "Siti A", phone: "081234567890" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).phone).toBe("081234567890");
  });

  it("clears phone when empty and rejects invalid input", async () => {
    await updateProfile(userId, { fullName: "Siti A", phone: "081234567890" });
    expect((await updateProfile(userId, { fullName: "Siti A", phone: "" })).phone).toBeNull();
    await expect(updateProfile(userId, { fullName: "S", phone: "" })).rejects.toBeInstanceOf(ZodError);
    await expect(updateProfile(userId, { fullName: "Siti", phone: "123" })).rejects.toBeInstanceOf(ZodError);
  });
});
