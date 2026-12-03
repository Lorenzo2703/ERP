import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { scanListSchema } from "../src/lib/scanning";

const admin = "11111111-1111-1111-1111-111111111111";
const other = "22222222-2222-2222-2222-222222222222";
let db: PGlite;
let articleId: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
  `);
  await db.exec(readFileSync("supabase/migrations/20261202000000_inventory.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261202010000_barcode_scanner.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261202020000_public_scanner.sql", "utf8"));
  await db.query("insert into auth.users values ($1,'admin@example.invalid'), ($2,'other@example.invalid')", [admin, other]);
  await db.query("insert into erp_private.admin(user_id) values ($1)", [admin]);
  await db.exec(readFileSync("supabase/migrations/20261203143000_users_audit.sql", "utf8"));
  await db.exec(`set role authenticated; set request.jwt.claim.sub = '${admin}';`);
});
afterAll(async () => { await db?.close(); });

describe("schema Supabase", () => {
  it("registra carico iniziale e blocca modifiche dirette", async () => {
    await db.query("select public.erp_save_article(null,null,'SKU','Nome','Categoria','kg',1000,0,100)");
    const article = (await db.query<{ id: string }>('select id from public."Articolo"')).rows[0];
    articleId = article.id;
    expect((await db.query('select * from public."Movimento"')).rows).toHaveLength(1);
    await expect(db.query('update public."Articolo" set "quantitaMilli" = 0')).rejects.toThrow();
  });
  it("protegge versioni e disponibilità e annulla lo storico su errore", async () => {
    await expect(db.query("select public.erp_save_article($1, 1, 'SKU','Nome','Categoria','kg',0,0,100)", [articleId]))
      .rejects.toThrow("un'altra scheda");
    await expect(db.query("select public.erp_record_movement($1,'SCARICO',1001,'')", [articleId]))
      .rejects.toThrow("Giacenza insufficiente");
    expect((await db.query<{ quantitaMilli: number }>('select "quantitaMilli" from public."Articolo"')).rows[0].quantitaMilli).toBe(1000);
    expect((await db.query('select * from public."Movimento"')).rows).toHaveLength(1);
    await db.query("select public.erp_record_movement($1,'SCARICO',1000,'')", [articleId]);
    expect((await db.query('select * from public."Movimento"')).rows).toHaveLength(2);
  });
  it("annulla la variazione quando l'inserimento dello storico fallisce", async () => {
    await db.exec(`reset role;
      create function public.test_fail_movement() returns trigger language plpgsql as $$
      begin raise exception 'test rollback'; end $$;
      create trigger test_fail before insert on public."Movimento" for each row execute function public.test_fail_movement();
      set role authenticated;`);
    try {
      await expect(db.query("select public.erp_record_movement($1,'CARICO',1,'')", [articleId]))
        .rejects.toThrow("test rollback");
      expect((await db.query<{ quantitaMilli: number }>('select "quantitaMilli" from public."Articolo"')).rows[0].quantitaMilli).toBe(0);
      expect((await db.query('select * from public."Movimento"')).rows).toHaveLength(2);
    } finally {
      await db.exec('reset role; drop trigger test_fail on public."Movimento"; drop function public.test_fail_movement(); set role authenticated;');
    }
  });
  it("conserva lo storico quando archivia e rifiuta ulteriori movimenti", async () => {
    await db.query("select public.erp_archive_article($1, 1)", [articleId]);
    await expect(db.query("select public.erp_record_movement($1,'CARICO',1,'')", [articleId])).rejects.toThrow("archiviato");
    expect((await db.query('select * from public."Movimento"')).rows).toHaveLength(2);
  });
  it("salva barcode senza perdere atomicità e li riserva anche dopo archiviazione", async () => {
    const save = (code: string, barcode: string, id: string | null = null, version: number | null = null) =>
      db.query("select public.erp_save_article_barcode($1,$2,$3,'Concime','Agricoltura','kg',1000,0,100,$4)", [id, version, code, barcode]);
    await save("PG-BAR", "0012345678905");
    const article = (await db.query<{ id: string }>('select id from public."Articolo" where codice=$1', ["PG-BAR"])).rows[0];
    const before = (await db.query('select * from public."Movimento"')).rows.length;
    await expect(save("PG-DUP", "0012345678905")).rejects.toThrow("unique");
    expect((await db.query('select * from public."Articolo" where codice=$1', ["PG-DUP"])).rows).toHaveLength(0);
    expect((await db.query('select * from public."Movimento"')).rows).toHaveLength(before);
    await db.query("select public.erp_archive_article($1,0)", [article.id]);
    await expect(save("PG-DUP", "0012345678905")).rejects.toThrow("unique");
    await save("PG-OTHER", "003");
    const active = (await db.query<{ id: string }>('select id from public."Articolo" where codice=$1', ["PG-OTHER"])).rows[0];
    await expect(db.query("select public.erp_save_article_barcode($1,0,'PG-OTHER','Concime','Agricoltura','kg',5000,0,100,'0012345678905')", [active.id])).rejects.toThrow("unique");
    expect((await db.query('select barcode,"quantitaMilli",versione from public."Articolo" where id=$1', [active.id])).rows[0]).toEqual({ barcode: "003", quantitaMilli: 1000, versione: 0 });
  });
  it("importa cataloghi atomicamente senza modificare articoli", async () => {
    const item = { barcode: "0000123", nome: "Sementi", categoria: "Agricoltura", unitaMisura: "conf" };
    const count = (await db.query('select * from public."Articolo"')).rows.length;
    await db.query("select public.erp_import_catalog($1::jsonb)", [JSON.stringify([item])]);
    await expect(db.query("select public.erp_import_catalog($1::jsonb)", [JSON.stringify([
      { ...item, barcode: "0000456" }, { ...item, barcode: "0000789", unitaMisura: "invalid" },
    ])])).rejects.toThrow();
    expect((await db.query('select * from public."ProdottoCatalogo"')).rows).toEqual([item]);
    expect((await db.query('select * from public."Articolo"')).rows).toHaveLength(count);
    await expect(db.query('insert into public."ProdottoCatalogo" values ($1,$2,$3,$4)', ["123", "A", "B", "kg"])).rejects.toThrow();
  });
  it("limita il QR anonimo al solo invio per 30 minuti senza esporre catalogo o coda", async () => {
    const id = randomUUID();
    const requestId = randomUUID();
    const hash = "c".repeat(64);
    const create = await db.query<{ valid: boolean }>(
      "select (public.erp_scan_session('create',$1,$2,null,null)->>'expiresAt')::timestamptz = now()+interval '30 minutes' as valid",
      [id, hash],
    );
    expect(create.rows[0].valid).toBe(true);
    const submit = (code = "0012345678905", token = hash, request = requestId, session = id) =>
      db.query("select public.erp_submit_scan($1,$2,$3,$4)", [session, token, code, request]);
    const counts = (await db.query('select (select count(*) from public."Articolo") as articles, (select count(*) from public."Movimento") as movements')).rows;
    try {
      await db.exec("reset role; set role anon; set request.jwt.claim.sub = '';");
      await submit();
      await submit();
      await expect(submit("001", "d".repeat(64))).rejects.toThrow("non valida");
      await expect(submit("001", hash, requestId, randomUUID())).rejects.toThrow("non valida");
      await expect(submit("999")).rejects.toThrow("non coerente");
      await expect(db.query('select * from public."Articolo"')).rejects.toThrow();
      await expect(db.query('select * from erp_private.scan')).rejects.toThrow();
      await expect(db.query("select public.erp_scan_session('list',$1,$2,null,null)", [id, hash])).rejects.toThrow();
      await expect(db.query("select public.erp_record_movement($1,'CARICO',1,'')", [articleId])).rejects.toThrow();
      await db.exec("reset role");
      expect((await db.query<{ count: number }>("select count(*)::int as count from erp_private.scan where session_id=$1", [id])).rows[0].count).toBe(1);
      await db.query("insert into erp_private.scan(session_id,id,barcode) select $1::uuid, md5('public-'||i)::uuid, '001' from generate_series(1,499) i", [id]);
      await db.exec("set role anon");
      await submit();
      await expect(submit("001", hash, randomUUID())).rejects.toThrow("Coda piena");
      await db.exec("reset role");
      await db.query("update erp_private.scan_session set expires_at=now()-interval '1 second' where id=$1", [id]);
      await db.exec("set role anon");
      await expect(submit()).rejects.toThrow("scaduta");
      await db.exec("reset role");
      await db.query("update erp_private.scan_session set expires_at=now()+interval '30 minutes' where id=$1", [id]);
      await db.query("update erp_private.admin set user_id=$1", [other]);
      await db.exec("set role anon");
      await expect(submit()).rejects.toThrow("non valida");
    } finally {
      await db.exec("reset role");
      await db.query("update erp_private.admin set user_id=$1", [admin]);
      await db.exec(`set role authenticated; set request.jwt.claim.sub='${admin}'`);
      await db.query("select public.erp_scan_session('close',$1,$2,null,null)", [id, hash]);
    }
    await db.exec("reset role; set role anon; set request.jwt.claim.sub=''");
    await expect(submit()).rejects.toThrow("revocata");
    await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${admin}'`);
    expect((await db.query('select (select count(*) from public."Articolo") as articles, (select count(*) from public."Movimento") as movements')).rows).toEqual(counts);
  });
  it("protegge sessioni QR, ritentativi, limiti, scadenza e revoca", async () => {
    const id = randomUUID();
    const request = randomUUID();
    const hash = "a".repeat(64);
    const rpc = (operation: string, token = hash, code: string | null = null, requestId: string | null = null, session = id) =>
      db.query<{ result: unknown }>("select public.erp_scan_session($1,$2::uuid,$3,$4,$5::uuid) as result", [operation, session, token, code, requestId]);
    await rpc("create");
    await expect(rpc("list", "b".repeat(64))).rejects.toThrow("revocata");
    await rpc("add", hash, "0012345678905", request);
    await rpc("add", hash, "0012345678905", request);
    const scans = scanListSchema.parse((await rpc("list")).rows[0].result);
    expect(scans).toHaveLength(1);
    expect(scans[0].barcode).toBe("0012345678905");
    await expect(rpc("add", hash, "999", request)).rejects.toThrow("non coerente");
    await rpc("remove", hash, null, request);
    expect((await rpc("list")).rows[0].result).toEqual([]);
    for (let i = 0; i < 4; i++) await rpc("create", hash, null, null, randomUUID());
    await expect(rpc("create", hash, null, null, randomUUID())).rejects.toThrow("Troppe sessioni");
    await db.exec("reset role");
    await db.query("insert into erp_private.scan(session_id,id,barcode) select $1::uuid, md5(i::text)::uuid, '001' from generate_series(1,500) i", [id]);
    await db.exec("set role authenticated");
    await expect(rpc("add", hash, "002", randomUUID())).rejects.toThrow("Coda piena");
    await db.exec("reset role");
    await db.query("update erp_private.scan_session set expires_at=now()-interval '1 second' where id=$1", [id]);
    await db.exec("set role authenticated");
    await expect(rpc("list")).rejects.toThrow("scaduta");
    await rpc("close");
    await expect(rpc("add", hash, "001", request)).rejects.toThrow("revocata");
    await expect(db.query("select * from erp_private.scan_session")).rejects.toThrow();
  });
  it("nega letture e RPC a un altro utente autenticato", async () => {
    await db.exec(`set request.jwt.claim.sub = '${other}'`);
    expect((await db.query('select * from public."Articolo"')).rows).toHaveLength(0);
    await expect(db.query("select public.erp_record_movement($1,'CARICO',1,'')", [articleId]))
      .rejects.toThrow("Non autorizzato");
    expect((await db.query('select * from public."ProdottoCatalogo"')).rows).toHaveLength(0);
    await expect(db.query("select public.erp_scan_session('create',$1,$2,null,null)", [randomUUID(), "a".repeat(64)])).rejects.toThrow("Non autorizzato");
    await expect(db.query("select public.erp_import_catalog('[]')")).rejects.toThrow("Non autorizzato");
    await expect(db.query("select public.erp_save_article_barcode(null,null,'X','A','B','kg',0,0,0,'123')")).rejects.toThrow("Non autorizzato");
    expect((await db.query('select * from public."RegistroAttivita"')).rows).toHaveLength(0);
    await expect(db.query("select public.erp_add_user($1)", [other])).rejects.toThrow("Non autorizzato");
    await expect(db.query("select public.erp_log_auth('ACCESSO')")).rejects.toThrow("Non autorizzato");
    await db.exec("reset role; set role anon");
    await expect(db.query('select * from public."Articolo"')).rejects.toThrow();
    await expect(db.query("select public.erp_scan_session('create',$1,$2,null,null)", [randomUUID(), "a".repeat(64)])).rejects.toThrow();
  });
  it("autorizza più amministratori e registra l'identità verificata senza permettere modifiche al registro", async () => {
    await db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '${admin}'`);
    await db.query("select public.erp_add_user($1)", [other]);
    try {
      expect((await db.query("select * from public.erp_list_users()")).rows).toHaveLength(2);
      await db.exec(`set request.jwt.claim.sub = '${other}'`);
      await db.query("select public.erp_log_auth('ACCESSO')");
      await db.query("select public.erp_save_article(null,null,'AUDIT','Articolo audit','Test','pz',3000,0,100)");
      const article = (await db.query<{ id: string }>('select id from public."Articolo" where codice=$1', ["AUDIT"])).rows[0];
      await db.query("select public.erp_record_movement($1,'SCARICO',1000,'Vendita')", [article.id]);
      await db.query("select public.erp_save_article($1,1,'AUDIT','Modificato','Test','pz',2000,0,100)", [article.id]);
      await db.query("select public.erp_archive_article($1,2)", [article.id]);
      await db.query("select public.erp_log_auth('USCITA')");
      const logs = (await db.query<{ actorId: string; username: string; azione: string }>('select "actorId", username, azione from public."RegistroAttivita" where "entitaId"=$1', [article.id])).rows;
      expect(logs.map((row) => row.azione).sort()).toEqual(["ARTICOLO_ARCHIVIATO", "ARTICOLO_CREATO", "ARTICOLO_MODIFICATO", "CARICO", "SCARICO"]);
      expect(logs.every((row) => row.actorId === other && row.username === "other@example.invalid")).toBe(true);
      await expect(db.query('delete from public."RegistroAttivita"')).rejects.toThrow();
      await expect(db.query('insert into public."RegistroAttivita"(username,azione,dettagli) values ($1,$2,$3)', ["fake", "CARICO", "fake"])).rejects.toThrow();
      await expect(db.query("select erp_private.write_audit('ACCESSO','fake',null)")).rejects.toThrow();
    } finally {
      await db.exec("reset role");
      await db.query("delete from erp_private.admin where user_id=$1", [other]);
      await db.exec(`set role authenticated; set request.jwt.claim.sub = '${admin}'`);
    }
  });
});
