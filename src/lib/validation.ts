import { z } from "zod";
import { MAX_SCALED, parseScaled } from "./numbers";

export const barcodeSchema = z.string().trim().min(1, "Inserisci il barcode.").max(64, "Barcode troppo lungo.")
  .regex(/^[A-Za-z0-9][A-Za-z0-9 ./_+-]*$/, "Barcode non supportato: usa un codice EAN/UPC o Code 128 stampabile.");

const decimal = (places: number, positive = false) =>
  z.string().refine((value) => {
    const parsed = parseScaled(value, places);
    return parsed !== null && (!positive || parsed > 0);
  }, `Inserisci un numero ${positive ? "maggiore di zero" : "non negativo"} con massimo ${places} decimali (massimo ${MAX_SCALED / 10 ** places}).`);

export const articoloSchema = z.object({
  codice: z.string().trim().min(1, "Inserisci il codice SKU.").max(40, "Massimo 40 caratteri.").transform((v) => v.toUpperCase()),
  barcode: z.union([barcodeSchema, z.literal("")]).optional(),
  nome: z.string().trim().min(1, "Inserisci il nome.").max(120, "Massimo 120 caratteri."),
  categoria: z.string().trim().min(1, "Inserisci la categoria.").max(60, "Massimo 60 caratteri."),
  unitaMisura: z.enum(["pz", "kg", "lt", "conf"], { error: "Seleziona un'unità di misura." }),
  quantita: decimal(3),
  scortaMinima: decimal(3),
  prezzoUnitario: decimal(2),
});

export const movimentoSchema = z.object({
  articoloId: z.string().min(1, "Seleziona un articolo."),
  tipo: z.enum(["CARICO", "SCARICO"], { error: "Seleziona il tipo di movimento." }),
  quantita: decimal(3, true),
  nota: z.string().trim().max(300, "Massimo 300 caratteri."),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Inserisci lo username o l'email.").max(254, "Username o email non validi."),
  password: z.string().min(1, "Inserisci la password.").max(128, "Password troppo lunga."),
});

export type ArticoloInput = z.input<typeof articoloSchema>;
export type MovimentoInput = z.input<typeof movimentoSchema>;
export type LoginInput = z.input<typeof loginSchema>;

export type ActionResult =
  | { ok: true; message: string; warning?: string }
  | { ok: false; message: string; fields?: Record<string, string[]> };
