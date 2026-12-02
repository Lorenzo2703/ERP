-- Apply once to a new Supabase project. No existing data is dropped or replaced.
begin;

create schema if not exists erp_private;
revoke all on schema erp_private from public, anon, authenticated;
grant usage on schema erp_private to authenticated;

create table erp_private.admin (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete restrict
);
revoke all on erp_private.admin from public, anon, authenticated;

create function erp_private.is_admin() returns boolean
language sql stable security definer set search_path = pg_catalog
as $$ select exists (select 1 from erp_private.admin where user_id = auth.uid()) $$;
revoke all on function erp_private.is_admin() from public, anon;
grant execute on function erp_private.is_admin() to authenticated;

create table public."Articolo" (
  id text primary key default gen_random_uuid()::text,
  codice text not null unique check (length(codice) between 1 and 40 and codice = upper(btrim(codice))),
  nome text not null check (length(btrim(nome)) between 1 and 120),
  categoria text not null check (length(btrim(categoria)) between 1 and 60),
  "unitaMisura" text not null check ("unitaMisura" in ('pz', 'kg', 'lt', 'conf')),
  "quantitaMilli" integer not null default 0 check ("quantitaMilli" between 0 and 2000000000),
  "scortaMinimaMilli" integer not null check ("scortaMinimaMilli" between 0 and 2000000000),
  "prezzoUnitarioCentesimi" integer not null check ("prezzoUnitarioCentesimi" between 0 and 2000000000),
  versione integer not null default 0 check (versione >= 0),
  "updatedAt" timestamptz not null default now(),
  "archivedAt" timestamptz
);
create index on public."Articolo" ("archivedAt", nome);

create table public."Movimento" (
  id text primary key default gen_random_uuid()::text,
  "articoloId" text not null references public."Articolo"(id) on delete restrict,
  tipo text not null check (tipo in ('CARICO', 'SCARICO')),
  "quantitaMilli" integer not null check ("quantitaMilli" between 1 and 2000000000),
  "giacenzaRisultanteMilli" integer not null check ("giacenzaRisultanteMilli" between 0 and 2000000000),
  nota text check (length(nota) <= 300),
  codice text not null,
  nome text not null,
  "unitaMisura" text not null check ("unitaMisura" in ('pz', 'kg', 'lt', 'conf')),
  "createdAt" timestamptz not null default now()
);
create index on public."Movimento" ("createdAt" desc, id desc);
create index on public."Movimento" ("articoloId");

alter table public."Articolo" enable row level security;
alter table public."Movimento" enable row level security;
revoke all on public."Articolo", public."Movimento" from public, anon, authenticated;
grant select on public."Articolo", public."Movimento" to authenticated;
create policy articolo_admin_read on public."Articolo" for select to authenticated using (erp_private.is_admin());
create policy movimento_admin_read on public."Movimento" for select to authenticated using (erp_private.is_admin());

create function public.erp_is_admin() returns boolean
language sql stable security definer set search_path = pg_catalog
as $$ select erp_private.is_admin() $$;
revoke all on function public.erp_is_admin() from public, anon;
grant execute on function public.erp_is_admin() to authenticated;

-- Definer functions are the only application write path. Both authorization and
-- validation are enforced here, even when called directly through PostgREST.
create function public.erp_save_article(
  p_id text, p_version integer, p_codice text, p_nome text, p_categoria text,
  p_unita text, p_quantita integer, p_scorta integer, p_prezzo integer
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare a public."Articolo"%rowtype; delta integer;
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  if p_codice is null or length(btrim(p_codice)) not between 1 and 40
     or p_nome is null or length(btrim(p_nome)) not between 1 and 120
     or p_categoria is null or length(btrim(p_categoria)) not between 1 and 60
     or p_unita is null or p_unita not in ('pz','kg','lt','conf')
     or p_quantita is null or p_quantita not between 0 and 2000000000
     or p_scorta is null or p_scorta not between 0 and 2000000000
     or p_prezzo is null or p_prezzo not between 0 and 2000000000
     or (p_id is not null and (p_version is null or p_version < 0))
  then raise exception 'Dati articolo non validi'; end if;
  if p_id is null then
    insert into public."Articolo" (codice, nome, categoria, "unitaMisura", "quantitaMilli", "scortaMinimaMilli", "prezzoUnitarioCentesimi")
      values (upper(btrim(p_codice)), btrim(p_nome), btrim(p_categoria), p_unita, p_quantita, p_scorta, p_prezzo) returning * into a;
    delta := p_quantita;
  else
    select * into a from public."Articolo" where id = p_id and "archivedAt" is null for update;
    if not found then raise exception 'Articolo non disponibile o archiviato.'; end if;
    if a.versione <> p_version then raise exception 'Articolo aggiornato in un''altra scheda. Chiudi il modulo e ricarica i dati.'; end if;
    delta := p_quantita - a."quantitaMilli";
    update public."Articolo" set codice = upper(btrim(p_codice)), nome = btrim(p_nome),
      categoria = btrim(p_categoria), "unitaMisura" = p_unita, "quantitaMilli" = p_quantita,
      "scortaMinimaMilli" = p_scorta, "prezzoUnitarioCentesimi" = p_prezzo,
      versione = versione + 1, "updatedAt" = now() where id = p_id returning * into a;
  end if;
  if delta <> 0 then
    insert into public."Movimento" ("articoloId", tipo, "quantitaMilli", "giacenzaRisultanteMilli", nota, codice, nome, "unitaMisura")
      values (a.id, case when delta > 0 then 'CARICO' else 'SCARICO' end, abs(delta), a."quantitaMilli",
        case when p_id is null then 'Giacenza iniziale' else 'Rettifica inventario' end, a.codice, a.nome, a."unitaMisura");
  end if;
  return jsonb_build_object('warn', p_id is not null and delta < 0 and a."quantitaMilli" <= a."scortaMinimaMilli",
    'nome', a.nome, 'quantitaMilli', a."quantitaMilli", 'unitaMisura', a."unitaMisura");
end $$;

create function public.erp_record_movement(p_id text, p_tipo text, p_quantita integer, p_nota text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare a public."Articolo"%rowtype; remaining integer;
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  if p_id is null or p_tipo is null or p_tipo not in ('CARICO','SCARICO') or p_quantita is null
    or p_quantita not between 1 and 2000000000 or length(p_nota) > 300 then raise exception 'Dati movimento non validi'; end if;
  select * into a from public."Articolo" where id = p_id and "archivedAt" is null for update;
  if not found then raise exception 'Articolo non disponibile o archiviato.'; end if;
  if p_tipo = 'SCARICO' and a."quantitaMilli" < p_quantita then raise exception 'Giacenza insufficiente.'; end if;
  if p_tipo = 'CARICO' and a."quantitaMilli" > 2000000000 - p_quantita then raise exception 'Il carico supera la giacenza massima supportata.'; end if;
  remaining := a."quantitaMilli" + case when p_tipo = 'CARICO' then p_quantita else -p_quantita end;
  update public."Articolo" set "quantitaMilli" = remaining, versione = versione + 1, "updatedAt" = now() where id = p_id;
  insert into public."Movimento" ("articoloId", tipo, "quantitaMilli", "giacenzaRisultanteMilli", nota, codice, nome, "unitaMisura")
    values (a.id, p_tipo, p_quantita, remaining, nullif(btrim(p_nota), ''), a.codice, a.nome, a."unitaMisura");
  return jsonb_build_object('warn', p_tipo = 'SCARICO' and remaining <= a."scortaMinimaMilli",
    'nome', a.nome, 'quantitaMilli', remaining, 'unitaMisura', a."unitaMisura");
end $$;

create function public.erp_archive_article(p_id text, p_version integer)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  update public."Articolo" set "archivedAt" = now(), "updatedAt" = now(), versione = versione + 1
    where id = p_id and versione = p_version and "archivedAt" is null;
  if not found then raise exception 'Articolo già archiviato o modificato. Ricarica i dati.'; end if;
end $$;

revoke all on function public.erp_save_article(text, integer, text, text, text, text, integer, integer, integer) from public, anon;
revoke all on function public.erp_record_movement(text, text, integer, text) from public, anon;
revoke all on function public.erp_archive_article(text, integer) from public, anon;
grant execute on function public.erp_save_article(text, integer, text, text, text, text, integer, integer, integer) to authenticated;
grant execute on function public.erp_record_movement(text, text, integer, text) to authenticated;
grant execute on function public.erp_archive_article(text, integer) to authenticated;
commit;
