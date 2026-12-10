import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";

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
      if (user?.id) token.id = user.id;
      if (user?.role) token.role = user.role;
      return token;
    },
    session({ session, token }) {
      if (token.id) session.user.id = token.id as string;
      if (token.role) session.user.role = token.role as Role;
      return session;
    },
  },
} satisfies NextAuthConfig;
