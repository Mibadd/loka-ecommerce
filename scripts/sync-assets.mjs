import { cpSync, mkdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

for (const dir of ["brand", "products"]) {
  const src = resolve(root, "assets", dir);
  if (!existsSync(src)) {
    console.warn(`assets:sync - skipped missing ${src}`);
    continue;
  }
  const dest = resolve(root, "public", "assets", dir);
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
}
console.log("assets:sync - copied assets/{brand,products} to public/assets/");
