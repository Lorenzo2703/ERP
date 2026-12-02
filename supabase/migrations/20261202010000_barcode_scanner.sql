-- Apply after 20261202000000_inventory.sql. Preserves existing inventory.
begin;

alter table public."Articolo" add column barcode text unique
  check (barcode is null or (length(barcode) between 1 and 64 and barcode ~ '^[A-Za-z0-9][A-Za-z0-9 ./_+-]*$'));

create table public."ProdottoCatalogo" (
  barcode text primary key check (length(barcode) between 1 and 64 and barcode ~ '^[A-Za-z0-9][A-Za-z0-9 ./_+-]*$'),
  nome text not null check (length(btrim(nome)) between 1 and 120),
  categoria text not null check (length(btrim(categoria)) between 1 and 60),
  "unitaMisura" text not null check ("unitaMisura" in ('pz','kg','lt','conf'))
);
alter table public."ProdottoCatalogo" enable row level security;
revoke all on public."ProdottoCatalogo" from public, anon, authenticated;
grant select on public."ProdottoCatalogo" to authenticated;
create policy catalog_admin_read on public."ProdottoCatalogo" for select to authenticated using (erp_private.is_admin());

create table erp_private.scan_session (
  id uuid primary key,
  token_hash text not null,
  owner uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
create table erp_private.scan (
  session_id uuid not null references erp_private.scan_session(id) on delete cascade,
  id uuid not null,
  barcode text not null,
  created_at timestamptz not null default now(),
  primary key (session_id, id)
);
revoke all on erp_private.scan_session, erp_private.scan from public, anon, authenticated;

create function public.erp_save_article_barcode(
  p_id text, p_version integer, p_codice text, p_nome text, p_categoria text,
  p_unita text, p_quantita integer, p_scorta integer, p_prezzo integer, p_barcode text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare result jsonb;
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  if p_barcode is not null and (length(p_barcode) not between 1 and 64 or p_barcode !~ '^[A-Za-z0-9][A-Za-z0-9 ./_+-]*$')
    then raise exception 'Barcode non valido'; end if;
  result := public.erp_save_article(p_id,p_version,p_codice,p_nome,p_categoria,p_unita,p_quantita,p_scorta,p_prezzo);
  update public."Articolo" set barcode = p_barcode where codice = upper(btrim(p_codice));
  return result;
end $$;
revoke all on function public.erp_save_article_barcode(text,integer,text,text,text,text,integer,integer,integer,text) from public,anon;
grant execute on function public.erp_save_article_barcode(text,integer,text,text,text,text,integer,integer,integer,text) to authenticated;

create function public.erp_import_catalog(p_rows jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare item jsonb;
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500
    then raise exception 'Catalogo non valido'; end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    insert into public."ProdottoCatalogo" (barcode,nome,categoria,"unitaMisura")
      values (item->>'barcode',item->>'nome',item->>'categoria',item->>'unitaMisura')
      on conflict (barcode) do update set nome=excluded.nome,categoria=excluded.categoria,"unitaMisura"=excluded."unitaMisura";
  end loop;
end $$;
revoke all on function public.erp_import_catalog(jsonb) from public,anon;
grant execute on function public.erp_import_catalog(jsonb) to authenticated;

create function public.erp_scan_session(p_operation text,p_id uuid,p_hash text,p_barcode text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare s erp_private.scan_session%rowtype; code text; result jsonb;
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  if p_id is null or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'Sessione non valida'; end if;
  if p_operation = 'create' then
    perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
    delete from erp_private.scan_session where expires_at <= now();
    if (select count(*) from erp_private.scan_session where owner=auth.uid()) >= 5
      then raise exception 'Troppe sessioni aperte. Chiudi le sessioni precedenti o attendi la scadenza.'; end if;
    insert into erp_private.scan_session values (p_id,p_hash,auth.uid(),now()+interval '15 minutes') returning * into s;
    return jsonb_build_object('expiresAt',s.expires_at);
  end if;
  select * into s from erp_private.scan_session where id=p_id and owner=auth.uid() and token_hash=p_hash for update;
  if not found then raise exception 'Sessione non valida o revocata. Scansiona un nuovo QR.'; end if;
  if p_operation='close' then delete from erp_private.scan_session where id=p_id; return 'null'::jsonb; end if;
  if s.expires_at <= now() then raise exception 'Sessione scaduta. Genera un nuovo QR sul computer.'; end if;
  if p_operation='add' then
    if p_request_id is null or p_barcode is null or length(p_barcode) not between 1 and 64
       or p_barcode !~ '^[A-Za-z0-9][A-Za-z0-9 ./_+-]*$' then raise exception 'Barcode non valido'; end if;
    select barcode into code from erp_private.scan where session_id=p_id and id=p_request_id;
    if found then
      if code <> p_barcode then raise exception 'Richiesta di scansione non coerente.'; end if;
      return 'null'::jsonb;
    end if;
    if (select count(*) from erp_private.scan where session_id=p_id) >= 500 then raise exception 'Coda piena. Gestisci le scansioni sul computer.'; end if;
    insert into erp_private.scan (session_id,id,barcode) values(p_id,p_request_id,p_barcode);
    return 'null'::jsonb;
  elsif p_operation='remove' then
    if p_request_id is null then raise exception 'Scansione non valida'; end if;
    delete from erp_private.scan where session_id=p_id and id=p_request_id;
    return 'null'::jsonb;
  elsif p_operation='list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'barcode',barcode,'createdAt',created_at) order by created_at desc,id),'[]'::jsonb)
      into result from erp_private.scan where session_id=p_id;
    return result;
  end if;
  raise exception 'Operazione non valida';
end $$;
revoke all on function public.erp_scan_session(text,uuid,text,text,uuid) from public,anon;
grant execute on function public.erp_scan_session(text,uuid,text,text,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
