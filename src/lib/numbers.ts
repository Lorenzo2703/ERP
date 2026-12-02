export const MAX_SCALED = 2_000_000_000;

export function parseScaled(value: string, decimals: number): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  if (fraction.length > decimals) return null;
  const result = Number(whole) * 10 ** decimals +
    Number(fraction.padEnd(decimals, "0"));
  return Number.isSafeInteger(result) && result <= MAX_SCALED ? result : null;
}

export function inputNumber(scaled: number, decimals = 3) {
  return (scaled / 10 ** decimals).toFixed(decimals).replace(/\.?0+$/, "").replace(".", ",") || "0";
}

export function quantity(value: number) {
  return new Intl.NumberFormat("it-IT", { maximumFractionDigits: 3 }).format(value);
}

export function euros(value: number) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(value);
}

export function stockStatus(quantita: number, scortaMinima: number) {
  if (quantita === 0) return "Esaurito";
  return quantita <= scortaMinima ? "Scorta bassa" : "Disponibile";
}

export function inventoryValue(rows: { quantitaMilli: number; prezzoUnitarioCentesimi: number }[]) {
  const thousandthsOfCent = rows.reduce(
    (sum, row) => sum + BigInt(row.quantitaMilli) * BigInt(row.prezzoUnitarioCentesimi),
    BigInt(0),
  );
  const cents = (thousandthsOfCent + BigInt(500)) / BigInt(1000);
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Valore del magazzino oltre il limite numerico supportato.");
  }
  return Number(cents) / 100;
}
