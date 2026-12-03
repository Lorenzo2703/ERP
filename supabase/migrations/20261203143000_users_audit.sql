begin;

alter table erp_private.admin drop column singleton;
alter table erp_private.admin add primary key (user_id);

create table public."RegistroAttivita" (
  id text primary key default gen_random_uuid()::text,
  "actorId" text,
  username text not null,
  azione text not null,
  "entitaId" text,
  dettagli text not null,
  "createdAt" timestamptz not null default now()
);
create index on public."RegistroAttivita" ("createdAt" desc, id desc);
alter table public."RegistroAttivita" enable row level security;
revoke all on public."RegistroAttivita" from public, anon, authenticated;
grant select on public."RegistroAttivita" to authenticated;
create policy registro_admin_read on public."RegistroAttivita"
  for select to authenticated using (erp_private.is_admin());

create function erp_private.write_audit(p_action text, p_details text, p_entity text default null)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare actor uuid := auth.uid(); actor_name text;
begin
  if actor is not null then
    select email into actor_name from auth.users where id = actor;
  end if;
  insert into public."RegistroAttivita" ("actorId", username, azione, "entitaId", dettagli)
    values (actor::text, coalesce(actor_name, 'Sistema'), p_action, p_entity, p_details);
end $$;
revoke all on function erp_private.write_audit(text, text, text) from public, anon, authenticated;

create function erp_private.audit_inventory()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare action text;
begin
  if tg_table_name = 'Movimento' then
    perform erp_private.write_audit(new.tipo,
      new.codice || ' · ' || (new."quantitaMilli"::numeric / 1000)::text || ' ' || new."unitaMisura"
        || case when new.nota is not null then ' · ' || new.nota else '' end, new."articoloId");
  else
    if tg_op = 'INSERT' then
      action := 'ARTICOLO_CREATO';
    elsif old."archivedAt" is null and new."archivedAt" is not null then
      action := 'ARTICOLO_ARCHIVIATO';
    elsif row(old.codice, old.barcode, old.nome, old.categoria, old."unitaMisura", old."scortaMinimaMilli", old."prezzoUnitarioCentesimi")
      is distinct from row(new.codice, new.barcode, new.nome, new.categoria, new."unitaMisura", new."scortaMinimaMilli", new."prezzoUnitarioCentesimi") then
      action := 'ARTICOLO_MODIFICATO';
    else
      return new;
    end if;
    perform erp_private.write_audit(action, new.codice || ' · ' || new.nome, new.id);
  end if;
  return new;
end $$;
revoke all on function erp_private.audit_inventory() from public, anon, authenticated;
create trigger audit_article after insert or update on public."Articolo"
  for each row execute function erp_private.audit_inventory();
create trigger audit_movement after insert on public."Movimento"
  for each row execute function erp_private.audit_inventory();

create function public.erp_log_auth(p_action text)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  if p_action not in ('ACCESSO', 'USCITA') or p_action is null then raise exception 'Azione non valida'; end if;
  perform erp_private.write_audit(p_action, case when p_action = 'ACCESSO' then 'Accesso effettuato' else 'Uscita richiesta' end);
end $$;
revoke all on function public.erp_log_auth(text) from public, anon;
grant execute on function public.erp_log_auth(text) to authenticated;

create function public.erp_list_users()
returns table (id uuid, username text)
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  return query select u.id, u.email::text from erp_private.admin a join auth.users u on u.id = a.user_id order by u.email;
end $$;
revoke all on function public.erp_list_users() from public, anon;
grant execute on function public.erp_list_users() to authenticated;

create function public.erp_add_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare user_name text;
begin
  if not erp_private.is_admin() then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  select email into user_name from auth.users where id = p_user_id;
  if not found then raise exception 'Utente Auth non trovato.'; end if;
  insert into erp_private.admin (user_id) values (p_user_id);
  perform erp_private.write_audit('UTENTE_AGGIUNTO', user_name, p_user_id::text);
end $$;
revoke all on function public.erp_add_user(uuid) from public, anon;
grant execute on function public.erp_add_user(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
