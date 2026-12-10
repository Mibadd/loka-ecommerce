import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1),
});

// Constant hash used to equalize timing when the user is missing or has no password.
const DUMMY_HASH = bcrypt.hashSync("loka-dummy-password", 12);

export async function authorizeCredentials(
  raw: unknown,
): Promise<{ id: string; email: string; name: string; role: Role } | null> {
  const parsed = credentialsSchema.safeParse(raw);
  if (!parsed.success) return null;
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user?.passwordHash || !ok) return null;
  return { id: user.id, email: user.email, name: user.fullName, role: user.role };
}

type GoogleProfile = { email?: string | null; email_verified?: boolean | null; name?: string | null; picture?: string | null };

/** Returns true (allow, with the DB user), false (deny) or a redirect string. */
export async function handleGoogleSignIn(
  profile: GoogleProfile | undefined,
): Promise<{ id: string; role: Role } | false | string> {
  if (profile?.email_verified !== true || !profile.email) return false;
  const email = profile.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.passwordHash) return "/login?error=EmailTerdaftar";
  if (existing) return { id: existing.id, role: existing.role };
  const created = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      fullName: profile.name ?? email.split("@")[0],
      avatarUrl: profile.picture ?? null,
      role: "BUYER",
      passwordHash: null,
    },
  });
  if (created.passwordHash) return "/login?error=EmailTerdaftar";
  return { id: created.id, role: created.role };
}
