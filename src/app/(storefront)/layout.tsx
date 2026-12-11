import { auth } from "@/lib/auth";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { BottomTabBar } from "@/components/layout/BottomTabBar";
import { CartDrawer } from "@/components/cart/CartDrawer";

export default async function StorefrontLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  return (
    <>
      <Navbar />
      <main className="mx-auto min-h-[60vh] max-w-7xl px-4 py-6 md:px-6">{children}</main>
      <Footer />
      <BottomTabBar />
      <CartDrawer userId={session?.user?.id ?? null} />
    </>
  );
}
