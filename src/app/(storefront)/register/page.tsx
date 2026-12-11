import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { originFromHeaders, safeCallbackUrl } from "@/lib/safe-redirect";
import { AuthLink, AuthShell } from "@/components/auth/AuthShell";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const metadata: Metadata = { title: "Daftar — LOKA" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string }> }) {
  const callbackUrl = safeCallbackUrl((await searchParams).callbackUrl, originFromHeaders(await headers()));
  if ((await auth())?.user?.id) redirect(callbackUrl);
  const google = !!process.env.AUTH_GOOGLE_ID;
  const loginHref = `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  return (
    <AuthShell
      title="Buat akun LOKA"
      subtitle="Daftar gratis dan mulai belanja."
      footer={
        <>
          Sudah punya akun? <AuthLink href={loginHref}>Masuk</AuthLink>
        </>
      }
    >
      <RegisterForm callbackUrl={callbackUrl} />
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
