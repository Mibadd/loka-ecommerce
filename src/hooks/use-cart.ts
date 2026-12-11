"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { CartGroup, CartLine, CartView } from "@/lib/cart";

export const cartKey = (userId: string | null | undefined) => ["cart", userId ?? "anon"] as const;
const CART_SCOPE = { id: "cart" } as const;

export class CartApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function request(path: string, init?: { method: string; body?: unknown }): Promise<CartView> {
  const res = await fetch(path, {
    method: init?.method ?? "GET",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new CartApiError(res.status, json?.code ?? "ERROR", json?.message ?? "Terjadi kesalahan, coba lagi");
  }
  return json as CartView;
}

/** Recompute totals after an optimistic edit (server stays the source of truth). */
function recalc(groups: CartGroup[]): CartView {
  const kept = groups.filter((g) => g.items.length > 0);
  let selectedSubtotal = 0;
  let selectedCount = 0;
  let totalCount = 0;
  for (const g of kept) {
    for (const l of g.items) {
      totalCount += l.quantity;
      if (l.isSelected) {
        selectedSubtotal += l.unitPrice * l.quantity;
        selectedCount += l.quantity;
      }
    }
  }
  return { groups: kept, selectedSubtotal, selectedCount, totalCount };
}

function mapLines(cart: CartView, fn: (line: CartLine, group: CartGroup) => CartLine | null): CartView {
  return recalc(
    cart.groups.map((g) => ({
      ...g,
      items: g.items.flatMap((l) => {
        const next = fn(l, g);
        return next ? [next] : [];
      }),
    })),
  );
}

export function useCart(opts: { userId?: string | null; enabled?: boolean; initialData?: CartView } = {}) {
  const { userId, enabled = true, initialData } = opts;
  const CART_KEY = cartKey(userId);
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: CART_KEY,
    queryFn: () => request("/api/cart"),
    enabled,
    initialData,
  });

  const settle = () => {
    // Refetch only when this is the last in-flight cart mutation, so quick successive edits don't flicker.
    if (qc.isMutating({ mutationKey: CART_KEY }) <= 1) qc.invalidateQueries({ queryKey: CART_KEY });
  };

  function optimistic<V>(
    mutationFn: (v: V) => Promise<CartView>,
    apply: (cart: CartView, v: V) => CartView,
  ) {
    return {
      mutationKey: CART_KEY,
      scope: CART_SCOPE,
      mutationFn,
      onMutate: async (v: V) => {
        await qc.cancelQueries({ queryKey: CART_KEY });
        const prev = qc.getQueryData<CartView>(CART_KEY);
        if (prev) qc.setQueryData<CartView>(CART_KEY, apply(prev, v));
        return { prev };
      },
      onError: (e: Error, _v: V, ctx: { prev?: CartView } | undefined) => {
        if (ctx?.prev) qc.setQueryData(CART_KEY, ctx.prev);
        toast.error(e.message);
      },
      onSettled: settle,
    };
  }

  const add = useMutation({
    mutationKey: CART_KEY,
    scope: CART_SCOPE,
    mutationFn: (v: { variantId: string; quantity: number }) => request("/api/cart", { method: "POST", body: v }),
    onSuccess: (data) => qc.setQueryData(CART_KEY, data),
  });

  const update = useMutation(
    optimistic(
      (v: { id: string; quantity?: number; isSelected?: boolean }) => {
        const { id, ...body } = v;
        return request(`/api/cart/items/${id}`, { method: "PATCH", body });
      },
      (cart, v) =>
        mapLines(cart, (l) => {
          if (l.id !== v.id) return l;
          return {
            ...l,
            quantity: v.quantity !== undefined ? Math.max(1, l.stock > 0 ? Math.min(v.quantity, l.stock) : v.quantity) : l.quantity,
            isSelected: v.isSelected !== undefined ? v.isSelected && l.isAvailable : l.isSelected,
          };
        }),
    ),
  );

  const toggleStore = useMutation(
    optimistic(
      (v: { storeId: string; isSelected: boolean }) =>
        request(`/api/cart/stores/${v.storeId}`, { method: "PATCH", body: { isSelected: v.isSelected } }),
      (cart, v) =>
        mapLines(cart, (l, g) =>
          g.store.id === v.storeId ? { ...l, isSelected: v.isSelected && l.isAvailable } : l,
        ),
    ),
  );

  const remove = useMutation(
    optimistic(
      (v: { id: string }) => request(`/api/cart/items/${v.id}`, { method: "DELETE" }),
      (cart, v) => mapLines(cart, (l) => (l.id === v.id ? null : l)),
    ),
  );

  return { cart: query.data, isLoading: query.isLoading, isError: query.isError, add, update, toggleStore, remove };
}
