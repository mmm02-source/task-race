-- 106 — the API refuses UPDATE without WHERE (safeupdate); give both statements an explicit condition
create or replace function public.admin_publish_site(p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._admin_only();
  update public.site_config set published = draft, published_at = now() where key is not null;
  insert into public.site_config_versions (snapshot, note, created_by)
  values ((select jsonb_object_agg(key, published) from public.site_config), left(coalesce(p_note, ''), 200), auth.uid());
  perform public._audit('publish_site', jsonb_build_object('note', p_note));
end $$;

create or replace function public.admin_restore_site(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare snap jsonb;
begin
  perform public._admin_only();
  select snapshot into snap from public.site_config_versions where id = p_id;
  if snap is null then raise exception 'not_found'; end if;
  update public.site_config s set draft = coalesce(snap -> s.key, '{}'::jsonb), draft_updated_at = now() where s.key is not null;
  perform public._audit('restore_site', jsonb_build_object('version', p_id));
end $$;
