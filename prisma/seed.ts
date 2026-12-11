import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seedDatabase } from "./seed-lib";
import { seedDemoData } from "./seed-demo";

const prisma = new PrismaClient();

seedDatabase(prisma)
  .then(() => console.log("Seed selesai."))
  .then(() => seedDemoData(prisma))
  .then(({ created }) => console.log(created ? "Data demo dibuat." : "Data demo sudah ada, dilewati."))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
