import type { Role } from "@prisma/client";

// Edge-safe (no Prisma/bcrypt runtime imports): used by auth.config.ts and middleware.
export function jwtCallback<T extends { id?: string; role?: Role }>(
  token: T,
  user?: { id?: string; role?: Role } | null,
): T {
  // Only a freshly authenticated server-side user may set id/role; client `update()` payloads never do.
  if (user?.id) {
    token.id = user.id;
    token.role = user.role;
  }
  return token;
}

export function sessionCallback<S extends { user: { id: string; role: Role } }>(
  session: S,
  token: { id?: string; role?: Role },
): S {
  if (token.id) session.user.id = token.id;
  if (token.role) session.user.role = token.role;
  return session;
}
