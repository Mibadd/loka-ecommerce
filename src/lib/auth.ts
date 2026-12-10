import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import type { Provider } from "next-auth/providers";
import { authorizeCredentials, handleGoogleSignIn } from "@/lib/auth-callbacks";
import { authConfig } from "@/lib/auth.config";

const providers: Provider[] = [
  Credentials({
    credentials: { email: {}, password: {} },
    authorize: (raw) => authorizeCredentials(raw),
  }),
];

if (process.env.AUTH_GOOGLE_ID) {
  providers.push(Google({ clientId: process.env.AUTH_GOOGLE_ID, clientSecret: process.env.AUTH_GOOGLE_SECRET }));
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers,
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      const res = await handleGoogleSignIn(profile);
      if (typeof res === "object") {
        user.id = res.id;
        user.role = res.role;
        return true;
      }
      return res;
    },
  },
});
