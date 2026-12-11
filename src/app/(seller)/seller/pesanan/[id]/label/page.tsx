import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { requireSeller } from "@/lib/seller-session";
import { AppError } from "@/lib/errors";
import { getSellerOrder, type SellerOrderDetail } from "@/lib/seller-orders";
import { PrintButton } from "@/components/seller/PrintButton";

export const metadata: Metadata = { title: "Label Pengiriman — LOKA" };
export const dynamic = "force-dynamic";

export default async function ShippingLabelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let seller;
  try {
    seller = await requireSeller();
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_SELLER") redirect("/seller/buka-toko");
    if (e instanceof AppError && e.status === 401) redirect(`/login?callbackUrl=${encodeURIComponent(`/seller/pesanan/${id}/label`)}`);
    throw e;
  }
  let o: SellerOrderDetail;
  try {
    o = await getSellerOrder(seller.store.id, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  return (
    <div className="min-h-screen bg-canvas p-4 text-ink print:bg-white print:p-0">
      <style>{`@page { size: A6; margin: 6mm; }`}</style>
      <div className="mx-auto mb-3 flex max-w-sm justify-end print:hidden">
        <PrintButton />
      </div>
      <article className="mx-auto flex max-w-sm flex-col gap-3 border-2 border-ink bg-white p-4 text-sm text-black print:max-w-none print:border">
        <header className="flex items-center justify-between border-b border-black pb-2">
          <Image src="/assets/brand/loka-logo.svg" alt="LOKA" width={88} height={28} className="h-7 w-auto" priority />
          <div className="text-right">
            <p className="font-bold">{o.courierName}</p>
            <p className="text-xs">{o.serviceName}</p>
          </div>
        </header>
        <section aria-label="Nomor resi" className="border-b border-black pb-2">
          <p className="text-xs">No. Resi</p>
          <p className="font-mono text-lg font-bold tracking-wider">{o.tracking?.trackingNumber ?? "Belum ada resi"}</p>
          <p className="font-mono text-xs">{o.invoiceNumber}</p>
        </section>
        <section aria-label="Penerima" className="border-b border-black pb-2">
          <p className="text-xs">Penerima</p>
          <p className="font-bold">
            {o.address.recipientName} &middot; {o.address.phone}
          </p>
          <p>
            {o.address.fullAddress}, {o.address.district}, {o.address.city}, {o.address.province} {o.address.postalCode}
          </p>
        </section>
        <section aria-label="Pengirim" className="border-b border-black pb-2">
          <p className="text-xs">Pengirim</p>
          <p className="font-bold">{o.store.name}</p>
          <p>{o.store.city}</p>
        </section>
        <section aria-label="Isi paket">
          <p className="text-xs">Isi paket</p>
          <ul className="list-disc pl-4">
            {o.items.map((i) => (
              <li key={i.id}>
                {i.name}
                {i.variantLabel ? ` (${i.variantLabel})` : ""} &times; {i.quantity}
              </li>
            ))}
          </ul>
        </section>
      </article>
    </div>
  );
}
