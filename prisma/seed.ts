import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seedDatabase } from "./seed-lib";

const prisma = new PrismaClient();

seedDatabase(prisma)
  .then(() => console.log("Seed selesai."))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
