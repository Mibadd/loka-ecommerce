import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { BottomTabBar } from "@/components/layout/BottomTabBar";

export default function StorefrontLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <main className="mx-auto min-h-[60vh] max-w-7xl px-4 py-6 md:px-6">{children}</main>
      <Footer />
      <BottomTabBar />
    </>
  );
}
