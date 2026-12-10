import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";
import { jwtCallback, sessionCallback } from "@/lib/auth-callbacks-pure";

const PROTECTED = ["/cart", "/checkout", "/payment", "/orders", "/account"];

// Edge-safe: no Prisma / bcrypt imports here.
export const authConfig = {
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
  providers: [],
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isProtected = PROTECTED.some((p) => nextUrl.pathname === p || nextUrl.pathname.startsWith(p + "/"));
      if (!isProtected) return true;
      return !!auth?.user;
    },
    jwt({ token, user }) {
      return jwtCallback(token as { id?: string; role?: Role }, user as { id?: string; role?: Role } | undefined);
    },
    session({ session, token }) {
      return sessionCallback(session, token as { id?: string; role?: Role });
    },
  },
} satisfies NextAuthConfig;
