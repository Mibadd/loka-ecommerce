"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Typing does not hit the API; only "Pakai" (apply) / "Hapus" (remove) change the applied code. */
export function VoucherInput({
  label,
  applied,
  errors,
  disabled,
  onApply,
}: {
  label: string;
  applied: string;
  errors: string[];
  disabled?: boolean;
  onApply: (code: string) => void;
}) {
  const [text, setText] = useState(applied);
  const id = `voucher-${label.replace(/\s+/g, "-").toLowerCase()}`;
  const dirty = text.trim().toUpperCase() !== applied;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onApply(text.trim().toUpperCase());
        }}
      >
        <Input
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Masukkan kode voucher"
          maxLength={40}
          autoCapitalize="characters"
          className="h-10 rounded-control font-mono uppercase"
          aria-invalid={errors.length > 0}
        />
        {applied && !dirty ? (
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="h-10 rounded-control px-4"
            onClick={() => {
              setText("");
              onApply("");
            }}
          >
            Hapus
          </Button>
        ) : (
          <Button
            type="submit"
            disabled={disabled || !dirty}
            className="h-10 rounded-control bg-accent px-4 text-white hover:bg-accent-hover"
          >
            Pakai
          </Button>
        )}
      </form>
      {errors.map((r) => (
        <p key={r} role="alert" className="text-xs text-danger">
          {r}
        </p>
      ))}
      {applied && errors.length === 0 && !dirty && <p className="text-xs text-success">Voucher {applied} dipakai.</p>}
    </div>
  );
}
