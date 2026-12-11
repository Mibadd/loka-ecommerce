import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

type Table = { head: string[]; rows: string[][] };

const TOPS: Table = {
  head: ["Ukuran", "Lingkar dada (cm)", "Panjang (cm)"],
  rows: [["S", "98", "68"], ["M", "104", "70"], ["L", "110", "72"], ["XL", "116", "74"]],
};
const BOTTOMS: Table = {
  head: ["Ukuran", "Lingkar pinggang (cm)", "Panjang (cm)"],
  rows: [["28", "72", "98"], ["30", "76", "100"], ["32", "80", "102"], ["34", "84", "104"]],
};
const SHOES: Table = {
  head: ["Ukuran", "Panjang kaki (cm)"],
  rows: [["39", "24.5"], ["40", "25.2"], ["41", "26.0"], ["42", "26.7"], ["43", "27.5"]],
};

const TOPS_SLUGS = ["atasan", "kaos", "kemeja", "hoodie", "jaket", "outer"];
const BOTTOM_SLUGS = ["celana", "bawahan", "rok"];
const SHOE_SLUGS = ["sepatu", "sneakers", "alas-kaki"];

function pick(categorySlug: string): Table | null {
  const has = (list: string[]) => list.some((k) => categorySlug.includes(k));
  if (has(SHOE_SLUGS)) return SHOES;
  if (has(BOTTOM_SLUGS)) return BOTTOMS;
  if (has(TOPS_SLUGS)) return TOPS;
  return null;
}

export function SizeChart({ categorySlug }: { categorySlug: string }) {
  const table = pick(categorySlug);
  return (
    <Accordion className="rounded-card border border-border bg-surface px-4">
      <AccordionItem value="size-chart">
        <AccordionTrigger className="text-sm font-semibold">Panduan Ukuran</AccordionTrigger>
        <AccordionContent>
          {table ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-ink-2">
                    {table.head.map((h) => (
                      <th key={h} scope="col" className="py-2 pr-4 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((r) => (
                    <tr key={r[0]} className="border-b border-border last:border-0">
                      {r.map((c, i) => (
                        <td key={i} className={`py-2 pr-4 ${i === 0 ? "font-medium" : "font-mono tabular-nums"}`}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-ink-2">
              Produk ini berukuran satu ukuran (all size). Dimensi dapat bervariasi sekitar 1-2 cm; lihat deskripsi produk untuk detailnya.
            </p>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
