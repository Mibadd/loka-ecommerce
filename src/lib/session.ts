import type { Role } from "@prisma/client";
import { auth } from "@/lib/auth";
import { AppError } from "@/lib/errors";

export async function requireUser(): Promise<{ id: string; role: Role; email: string; name: string }> {
  const session = await auth();
  const u = session?.user;
  if (!u?.id) throw new AppError("UNAUTHORIZED", "Silakan masuk terlebih dahulu", 401);
  return { id: u.id, role: u.role ?? "BUYER", email: u.email ?? "", name: u.name ?? "" };
}
