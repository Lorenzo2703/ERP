-- Apply after the inventory and barcode scanner migrations.
-- The QR capability grants submission only, never inventory or queue access.
begin;

create or replace function public.erp_scan_session(p_operation text,p_id uuid,p_hash text,p_barcode text,p_request_id uuid)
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
    insert into erp_private.scan_session values (p_id,p_hash,auth.uid(),now()+interval '30 minutes') returning * into s;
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

create function public.erp_submit_scan(p_id uuid, p_hash text, p_barcode text, p_request_id uuid)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare s erp_private.scan_session%rowtype; code text;
begin
  if p_id is null or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Sessione non valida, scaduta o revocata. Scansiona un nuovo QR.';
  end if;
  select session.* into s from erp_private.scan_session session
    where session.id = p_id and session.token_hash = p_hash and session.expires_at > now()
      and exists (select 1 from erp_private.admin admin where admin.user_id = session.owner)
    for update of session;
  if not found then
    raise exception 'Sessione non valida, scaduta o revocata. Scansiona un nuovo QR.';
  end if;
  if p_request_id is null or p_barcode is null or length(p_barcode) not between 1 and 64
     or p_barcode !~ '^[A-Za-z0-9][A-Za-z0-9 ./_+-]*$' then
    raise exception 'Barcode non valido';
  end if;
  select barcode into code from erp_private.scan where session_id = p_id and id = p_request_id;
  if found then
    if code <> p_barcode then raise exception 'Richiesta di scansione non coerente.'; end if;
    return;
  end if;
  if (select count(*) from erp_private.scan where session_id = p_id) >= 500 then
    raise exception 'Coda piena. Gestisci le scansioni sul computer.';
  end if;
  insert into erp_private.scan (session_id, id, barcode) values (p_id, p_request_id, p_barcode);
end $$;

revoke all on function public.erp_submit_scan(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.erp_submit_scan(uuid,text,text,uuid) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
