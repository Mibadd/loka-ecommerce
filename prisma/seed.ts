import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seedDatabase } from "./seed-lib";
import { seedDemoData } from "./seed-demo";

const prisma = new PrismaClient();

seedDatabase(prisma)
  .then(() => console.log("Seed selesai."))
  .then(async () => {
    if (process.env.SEED_DEMO_DATA === "false") {
      console.log("Data demo dilewati (SEED_DEMO_DATA=false).");
      return;
    }
    const { created } = await seedDemoData(prisma);
    console.log(created ? "Data demo dibuat." : "Data demo sudah ada, dilewati.");
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
