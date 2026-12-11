import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { getPaymentForUser } from "@/lib/payments";
import { PaymentClient, type PaymentViewJson } from "@/components/payment/PaymentClient";

export const metadata: Metadata = { title: "Pembayaran — LOKA" };

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect(`/login?callbackUrl=${encodeURIComponent(`/payment/${id}`)}`);

  let view;
  try {
    view = await getPaymentForUser(userId, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const initial: PaymentViewJson = {
    ...view,
    expiredAt: view.expiredAt.toISOString(),
    paidAt: view.paidAt?.toISOString() ?? null,
  };
  return <PaymentClient initial={initial} showSandboxHelper={process.env.NODE_ENV !== "production"} />;
}
