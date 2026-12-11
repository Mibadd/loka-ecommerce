"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const MAX = 1000;

export function ReviewDialog({ orderItemId, productName }: { orderItemId: string; productName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");

  async function submit() {
    if (rating < 1) {
      toast.error("Pilih nilai bintang terlebih dahulu");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderItemId, rating, comment }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.message ?? "Gagal mengirim ulasan");
        if (res.status === 409) {
          setOpen(false);
          router.refresh();
        }
        return;
      }
      toast.success("Terima kasih atas ulasanmu!");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" className="h-9 rounded-control" />}>Beri Ulasan</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Beri ulasan</DialogTitle>
          <DialogDescription className="line-clamp-2">{productName}</DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Nilai produk</legend>
          <div role="radiogroup" aria-label="Nilai produk" className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="relative cursor-pointer">
                <input
                  type="radio"
                  name={`rating-${orderItemId}`}
                  value={n}
                  checked={rating === n}
                  onChange={() => setRating(n)}
                  className="peer sr-only"
                  aria-label={`${n} bintang`}
                />
                <Star
                  aria-hidden
                  className={`size-8 rounded-sm peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${n <= rating ? "fill-current text-warning" : "text-ink-2"}`}
                />
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1">
          <label htmlFor={`comment-${orderItemId}`} className="text-sm font-medium">
            Ulasan (opsional)
          </label>
          <Textarea
            id={`comment-${orderItemId}`}
            value={comment}
            maxLength={MAX}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Ceritakan pengalamanmu dengan produk ini"
            className="min-h-24"
          />
          <p className="text-right text-xs tabular-nums text-ink-2" aria-live="polite">
            {comment.length}/{MAX}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
            Batal
          </Button>
          <Button disabled={busy} onClick={submit} className="bg-accent text-white hover:bg-accent-hover">
            {busy ? "Mengirim..." : "Kirim Ulasan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
