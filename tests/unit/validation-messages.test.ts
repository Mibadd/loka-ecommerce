import { describe, expect, it } from "vitest";
import { addressSchema } from "@/lib/address-schema";
import { profileSchema, registerSchema } from "@/lib/users";

const ENGLISH = /too (small|big)|expected|invalid input|invalid string|invalid email|must|characters/i;

describe("user-facing validation messages are Indonesian", () => {
  it("address: every failing rule has an Indonesian message", () => {
    const r = addressSchema.safeParse({
      label: "",
      recipientName: "A",
      phone: "123",
      province: "Atlantis",
      city: "B",
      district: "C",
      postalCode: "12",
      fullAddress: "abc",
    });
    expect(r.success).toBe(false);
    const byPath = Object.fromEntries(r.error!.issues.map((i) => [i.path.join("."), i.message]));
    expect(byPath).toEqual({
      label: "Label alamat wajib diisi",
      recipientName: "Nama penerima minimal 2 karakter",
      phone: "Nomor telepon tidak valid",
      province: "Provinsi tidak valid",
      city: "Kota/kabupaten minimal 2 karakter",
      district: "Kecamatan minimal 2 karakter",
      postalCode: "Kode pos harus 5 digit",
      fullAddress: "Alamat lengkap minimal 5 karakter",
    });
  });

  it("address: max-length and missing-field messages are Indonesian too", () => {
    const long = (n: number) => "x".repeat(n);
    const r = addressSchema.safeParse({
      label: long(41),
      recipientName: long(81),
      phone: "081234567890",
      province: "DKI Jakarta",
      city: long(81),
      district: long(81),
      postalCode: "12345",
      fullAddress: long(301),
    });
    expect(r.success).toBe(false);
    for (const i of r.error!.issues) {
      expect(i.message).toMatch(/^Maksimal \d+ karakter$/);
    }
    const missing = addressSchema.safeParse({});
    expect(missing.success).toBe(false);
    for (const i of missing.error!.issues) expect(i.message).not.toMatch(ENGLISH);
  });

  it("register and profile schemas", () => {
    const reg = registerSchema.safeParse({ fullName: "A", email: "nope", password: "short" });
    expect(reg.success).toBe(false);
    const msgs = reg.error!.issues.map((i) => i.message);
    expect(msgs).toEqual(["Nama minimal 2 karakter", "Format email tidak valid", "Password minimal 8 karakter"]);
    const prof = profileSchema.safeParse({ fullName: "x".repeat(81) });
    expect(prof.error!.issues.map((i) => i.message)).toEqual(["Nama maksimal 80 karakter"]);
  });
});
