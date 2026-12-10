import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(100),
});

export async function registerUser(input: { fullName: string; email: string; password: string }): Promise<{ id: string }> {
  const data = registerSchema.parse(input);
  const exists = await prisma.user.findUnique({ where: { email: data.email }, select: { id: true } });
  if (exists) throw new AppError("EMAIL_TAKEN", "Email sudah terdaftar", 409);
  const passwordHash = await bcrypt.hash(data.password, 12);
  try {
    const user = await prisma.user.create({
      data: { email: data.email, fullName: data.fullName, passwordHash, role: "BUYER" },
      select: { id: true },
    });
    return user;
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new AppError("EMAIL_TAKEN", "Email sudah terdaftar", 409);
    throw e;
  }
}
