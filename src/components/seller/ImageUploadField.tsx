"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

/** Uploads one image to /api/seller/uploads and reports the stored URL through `onChange`. */
export function ImageUploadField({
  label,
  purpose,
  value,
  onChange,
  shape = "square",
}: {
  label: string;
  purpose: "product" | "store-logo" | "store-banner";
  value: string | null;
  onChange: (url: string | null) => void;
  shape?: "square" | "wide";
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = `upload-${purpose}`;

  function upload(file: File) {
    setError(null);
    setProgress(0);
    const body = new FormData();
    body.append("file", file);
    body.append("purpose", purpose);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/seller/uploads");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => {
      setProgress(null);
      setError("Gagal mengunggah gambar");
    };
    xhr.onload = () => {
      setProgress(null);
      let json: { url?: string; message?: string } = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error body */
      }
      if (xhr.status >= 200 && xhr.status < 300 && json.url) onChange(json.url);
      else setError(json.message ?? "Gagal mengunggah gambar");
    };
    xhr.send(body);
  }

  const box = shape === "wide" ? "h-24 w-48" : "size-24";
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-3">
        <div className={`${box} shrink-0 overflow-hidden rounded-control border border-border bg-muted`}>
          {value && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt={`Pratinjau ${label.toLowerCase()}`} className="size-full object-cover" />
          )}
        </div>
        <div className="flex flex-col items-start gap-2">
          <input
            ref={inputRef}
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = "";
            }}
          />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={progress !== null}
              className="h-9 rounded-control px-3"
              onClick={() => inputRef.current?.click()}
            >
              {progress !== null ? `Mengunggah ${progress}%` : value ? "Ganti gambar" : "Pilih gambar"}
            </Button>
            {value && progress === null && (
              <Button type="button" variant="ghost" className="h-9 rounded-control px-3" onClick={() => onChange(null)}>
                Hapus
              </Button>
            )}
          </div>
          <p className="text-xs text-ink-2">JPG, PNG, atau WebP, maksimal 2 MB.</p>
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
