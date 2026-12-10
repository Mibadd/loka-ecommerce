export const PROVINCES: string[] = [
  "Aceh", "Sumatera Utara", "Sumatera Barat", "Riau", "Kepulauan Riau", "Jambi",
  "Sumatera Selatan", "Kepulauan Bangka Belitung", "Bengkulu", "Lampung",
  "DKI Jakarta", "Jawa Barat", "Banten", "Jawa Tengah", "DI Yogyakarta", "Jawa Timur",
  "Bali", "Nusa Tenggara Barat", "Nusa Tenggara Timur",
  "Kalimantan Barat", "Kalimantan Tengah", "Kalimantan Selatan", "Kalimantan Timur", "Kalimantan Utara",
  "Sulawesi Utara", "Gorontalo", "Sulawesi Tengah", "Sulawesi Barat", "Sulawesi Selatan", "Sulawesi Tenggara",
  "Maluku", "Maluku Utara",
  "Papua", "Papua Barat", "Papua Barat Daya", "Papua Selatan", "Papua Tengah", "Papua Pegunungan",
];

export type Region = "JABODETABEK" | "JABAR" | "JAVA" | "OUTER";

const JABODETABEK_CITIES = ["jakarta", "bogor", "depok", "tangerang", "bekasi"];
const JAVA_PROVINCES = ["banten", "dki jakarta", "jawa tengah", "di yogyakarta", "jawa timur"];

export function regionOf(city: string, province: string): Region {
  const c = city.trim().toLowerCase();
  const p = province.trim().toLowerCase();
  if (JABODETABEK_CITIES.some((k) => c.includes(k))) return "JABODETABEK";
  if (p === "jawa barat") return "JABAR";
  if (JAVA_PROVINCES.includes(p)) return "JAVA";
  return "OUTER";
}
