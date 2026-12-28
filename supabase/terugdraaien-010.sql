-- Draait 010 terug: verwijdert de adresvelden. LET OP: ingevulde adressen verdwijnen definitief.
-- De aanmeldingen zelf blijven staan. Onderaan verschijnt "teruggedraaid".

begin;

set local idle_in_transaction_session_timeout = '10s';

select cron.unschedule(jobid) from cron.job where jobname = 'adressen-opschonen';

create or replace function public.admin_signups(p_event uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'email', email, 'guests', guests, 'language', language, 'allergies', allergies,
      'created', to_char(created_at at time zone 'Europe/Amsterdam', 'YYYY-MM-DD HH24:MI')
    ) order by created_at)
    from public.signups where event_id = p_event
  ), '[]'::jsonb);
end;
$$;

drop function if exists public.join_event_with_address(uuid, text, text, integer, text, text, text, boolean, text, text, text);
drop function if exists private.delete_expired_addresses();

alter table public.signups
  drop column if exists street,
  drop column if exists postal_code,
  drop column if exists city;

commit;

select 'teruggedraaid' as uitkomst;
