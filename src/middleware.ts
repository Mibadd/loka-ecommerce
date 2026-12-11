import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

export default NextAuth(authConfig).auth;

export const config = {
  matcher: ["/cart", "/checkout/:path*", "/payment/:path*", "/orders/:path*", "/account/:path*", "/seller/:path*"],
};
