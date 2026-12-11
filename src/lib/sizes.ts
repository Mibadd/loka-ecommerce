/** No size chart for one-size goods (bags) or volumes (tumblers): every size is empty, "One Size" or "... ml". */
export function hasApparelSizes(sizes: (string | null | undefined)[]): boolean {
  return sizes.some((raw) => {
    const s = (raw ?? "").trim().toLowerCase();
    return s !== "" && s !== "one size" && !s.endsWith("ml");
  });
}
