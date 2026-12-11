import { prisma } from "@/lib/prisma";
import { advanceOrder, dueOrderWhere } from "@/lib/fulfillment";

const BATCH = 500;

/** Advance every order whose time rule (a)/(b)/(c) is due. Returns how many changed status. */
export async function advanceDueOrders(now: Date = new Date()): Promise<number> {
  const due = await prisma.order.findMany({
    where: dueOrderWhere(now),
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: { id: true, status: true },
  });
  let changed = 0;
  for (const o of due) {
    try {
      if ((await advanceOrder(o.id, now)) !== o.status) changed += 1;
    } catch (e) {
      console.error(`[advance-orders] failed for ${o.id}`, e);
    }
  }
  return changed;
}
