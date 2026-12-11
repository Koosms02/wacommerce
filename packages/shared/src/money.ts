/**
 * Convert what a seller types ("45", "45.5", "R45,50", "1 250.00") into integer cents.
 * Uses string arithmetic only, never floats. Returns null if it is not a valid amount.
 */
export function randToCents(input: string): number | null {
  const cleaned = input.trim().replace(/^R\s*/i, "").replace(/[\s ]/g, "");
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const rand = Number(match[1]);
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  return rand * 100 + cents;
}

/** Integer cents to a plain editable string: 4550 -> "45.50". */
export function centsToRandInput(cents: number): string {
  const rand = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, "0");
  return `${rand}.${rest}`;
}

/** Integer cents to a display string: 4550 -> "R45.50". */
export function formatRand(cents: number): string {
  const rand = Math.floor(cents / 100).toLocaleString("en-ZA").replace(/,/g, " ");
  return `R${rand}.${String(cents % 100).padStart(2, "0")}`;
}
