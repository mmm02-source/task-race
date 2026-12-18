-- 116 (owner request 2026-12-18): a controller can delete a task completely: the template, every released copy and
-- every participant's tick on it. مشكاه points of the affected participants are recalculated. Typed confirm, audited.
create or replace function public.admin_purge_template(p_id bigint, p_confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.task_templates; uids uuid[]; u uuid; n_ticks int;
begin
  perform public._admin_only();
  if p_confirm is distinct from 'احذف' then raise exception 'confirm_required'; end if;
  select * into t from public.task_templates where id = p_id for update;
  if t.id is null then raise exception 'not_found'; end if;
  select array_agg(distinct user_id) into uids from public.comp_completions x join public.task_instances i on i.id = x.instance_id where i.template_id = p_id;
  select (select count(*) from public.comp_completions x join public.task_instances i on i.id = x.instance_id where i.template_id = p_id)
       + (select count(*) from public.task_completions x join public.task_instances i on i.id = x.instance_id where i.template_id = p_id) into n_ticks;
  delete from public.comp_completions where instance_id in (select id from public.task_instances where template_id = p_id);
  delete from public.task_completions where instance_id in (select id from public.task_instances where template_id = p_id);
  update public.achievements set habit_template_id = null where habit_template_id = p_id;
  delete from public.task_instances where template_id = p_id;
  delete from public.task_templates where id = p_id;
  foreach u in array coalesce(uids, '{}') loop perform public._refresh_score(u); end loop;
  perform nextval('public.board_version');
  perform public._audit('purge_template', jsonb_build_object('id', p_id, 'title', t.title, 'section', t.section, 'ticks', n_ticks));
  return jsonb_build_object('ticks', n_ticks);
end $$;
revoke all on function public.admin_purge_template(bigint, text) from public, anon, authenticated;
grant execute on function public.admin_purge_template(bigint, text) to authenticated;
