import "dotenv/config";
import { prisma } from "@/lib/prisma";
import { expireOverduePayments } from "@/lib/jobs/expire-orders";

expireOverduePayments()
  .then((n) => console.log(`Payment kedaluwarsa diproses: ${n}`))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
