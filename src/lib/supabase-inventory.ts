import "server-only";
import { createClient } from "./server";
import { articoloSchema, movimentoSchema } from "./validation";
import { inputNumber, parseScaled } from "./numbers";
import { InventoryError } from "./inventory";

type Result = { warn: boolean; nome: string; quantitaMilli: number; unitaMisura: string };
type RpcError = { code: string; message: string };

function check(error: RpcError | null) {
  if (!error) return;
  if (error.code === "23505") throw new InventoryError("Codice SKU o barcode già presente, anche tra gli articoli archiviati.");
  const allowed = [
    "Articolo non disponibile o archiviato.",
    "Articolo aggiornato in un'altra scheda. Chiudi il modulo e ricarica i dati.",
    "Giacenza insufficiente.",
    "Il carico supera la giacenza massima supportata.",
    "Articolo già archiviato o modificato. Ricarica i dati.",
  ];
  if (allowed.includes(error.message)) throw new InventoryError(error.message);
  throw new Error("Operazione database non riuscita");
}

function result(data: unknown) {
  const row = data as Result;
  return { warning: row.warn
    ? `${row.nome}: rimangono ${inputNumber(row.quantitaMilli)} ${row.unitaMisura}. Scorta minima raggiunta.`
    : undefined };
}

export async function saveCloudArticle(raw: unknown, identity?: { id: string; versione: number }) {
  const data = articoloSchema.parse(raw);
  const client = await createClient();
  const response = await client.rpc(data.barcode === undefined ? "erp_save_article" : "erp_save_article_barcode", {
    p_id: identity?.id ?? null, p_version: identity?.versione ?? null,
    p_codice: data.codice, p_nome: data.nome, p_categoria: data.categoria, p_unita: data.unitaMisura,
    p_quantita: parseScaled(data.quantita, 3), p_scorta: parseScaled(data.scortaMinima, 3),
    p_prezzo: parseScaled(data.prezzoUnitario, 2),
    ...(data.barcode !== undefined ? { p_barcode: data.barcode || null } : {}),
  });
  check(response.error);
  return result(response.data);
}

export async function recordCloudMovement(raw: unknown) {
  const data = movimentoSchema.parse(raw);
  const client = await createClient();
  const response = await client.rpc("erp_record_movement", {
    p_id: data.articoloId, p_tipo: data.tipo, p_quantita: parseScaled(data.quantita, 3), p_nota: data.nota,
  });
  check(response.error);
  return result(response.data);
}

export async function archiveCloudArticle(id: string, version: number) {
  const client = await createClient();
  const response = await client.rpc("erp_archive_article", { p_id: id, p_version: version });
  check(response.error);
}
