import type { Metadata } from "next";
import { requireSeller } from "@/lib/seller-session";
import { StoreSettingsForm } from "@/components/seller/StoreSettingsForm";

export const metadata: Metadata = { title: "Pengaturan Toko — Seller Center LOKA" };

export default async function SellerSettingsPage() {
  const { store } = await requireSeller();
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-bold">Pengaturan Toko</h1>
      <StoreSettingsForm
        store={{
          name: store.name,
          description: store.description,
          province: store.province,
          city: store.city,
          operatingHours: store.operatingHours,
          logoUrl: store.logoUrl,
          bannerUrl: store.bannerUrl,
          bankName: store.bankName,
          bankAccountNumber: store.bankAccountNumber,
          bankAccountName: store.bankAccountName,
        }}
      />
    </div>
  );
}
