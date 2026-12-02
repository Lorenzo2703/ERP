import Papa from "papaparse";
import { catalogImportSchema } from "./scanning";

export function parseCatalogCsv(text: string) {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true, skipEmptyLines: "greedy", dynamicTyping: false,
    transformHeader: (header) => header.trim().replace(/^\uFEFF/, ""),
  });
  const headers = parsed.meta.fields ?? [];
  const required = ["barcode", "nome", "categoria", "unitaMisura"];
  if (parsed.errors.length || headers.length !== required.length || required.some((name) => !headers.includes(name))) {
    throw new Error("CSV non valido. Usa solo le intestazioni barcode,nome,categoria,unitaMisura e verifica separatori e virgolette.");
  }
  const result = catalogImportSchema.safeParse(parsed.data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const row = typeof issue?.path[0] === "number" ? ` alla riga ${issue.path[0] + 2}` : "";
    throw new Error(`Catalogo non valido${row}: ${issue?.message ?? "controlla i dati"}`);
  }
  return result.data;
}
