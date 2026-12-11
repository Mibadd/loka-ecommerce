import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { originFromHeaders, safeCallbackUrl } from "@/lib/safe-redirect";
import { AuthLink, AuthShell } from "@/components/auth/AuthShell";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = { title: "Masuk — LOKA" };

const ERRORS: Record<string, string> = {
  EmailTerdaftar: "Email sudah terdaftar. Silakan masuk dengan password.",
  CredentialsSignin: "Email atau password salah.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl, originFromHeaders(await headers()));
  if ((await auth())?.user?.id) redirect(callbackUrl);
  const error = sp.error ? (ERRORS[sp.error] ?? "Terjadi kesalahan saat masuk. Silakan coba lagi.") : null;
  const google = !!process.env.AUTH_GOOGLE_ID;
  const registerHref = `/register?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  return (
    <AuthShell
      title="Masuk ke LOKA"
      subtitle="Belanja fashion dari toko-toko pilihan."
      footer={
        <>
          Belum punya akun? <AuthLink href={registerHref}>Daftar</AuthLink>
        </>
      }
    >
      {error && (
        <p role="alert" className="rounded-control border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <LoginForm callbackUrl={callbackUrl} />
      {google && (
        <>
          <div className="flex items-center gap-3 text-xs text-ink-2">
            <span className="h-px flex-1 bg-border" /> atau <span className="h-px flex-1 bg-border" />
          </div>
          <GoogleButton callbackUrl={callbackUrl} />
        </>
      )}
    </AuthShell>
  );
}
