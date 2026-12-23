-- 006: inzichten. Telt bezoeken en kliks als totalen per dag. Er wordt niets over een persoon bewaard.
-- Dit bestand mag je veilig opnieuw uitvoeren. Onderaan verschijnt het aantal beheerfuncties: dat moet 11 zijn.

begin;

create table if not exists public.stats (
  day date not null,
  metric text not null,
  detail text not null,
  total integer not null default 0 check (total >= 0),
  primary key (day, metric, detail)
);
alter table public.stats enable row level security;
revoke all on public.stats from public, anon, authenticated;

create or replace function private.add_stat(p_metric text, p_detail text)
returns void
language sql
set search_path = ''
as $$
  -- De bovengrens voorkomt dat misbruik de teller laat vastlopen.
  insert into public.stats as s (day, metric, detail, total)
  values ((now() at time zone 'Europe/Amsterdam')::date, p_metric, p_detail, 1)
  on conflict (day, metric, detail) do update set total = s.total + 1 where s.total < 1000000;
$$;

-- Alleen waarden uit deze vaste lijsten worden geteld, zodat niemand eigen tekst kan opslaan.
create or replace function public.count_visit(p_source text, p_device text, p_language text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_source is null or p_source not in
      ('direct', 'instagram', 'facebook', 'tiktok', 'whatsapp', 'google', 'zoekmachine', 'qr', 'anders')
    or p_device is null or p_device not in ('telefoon', 'tablet', 'computer')
    or p_language is null or p_language not in ('nl', 'en')
  then
    return;
  end if;
  perform private.add_stat('bezoek', 'totaal');
  perform private.add_stat('bron', p_source);
  perform private.add_stat('apparaat', p_device);
  perform private.add_stat('taal', p_language);
  perform private.add_stat('uur', to_char(now() at time zone 'Europe/Amsterdam', 'HH24'));
end;
$$;

create or replace function public.count_action(p_action text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_action in ('klik', 'instagram', 'runclub_knop', 'runclub_link', 'amsterdam_link', 'kaart', 'menu',
    'aanmelden', 'op_de_hoogte', 'taal', 'aangemeld', 'te_laat', 'mailinglijst')
  then
    perform private.add_stat('actie', p_action);
  end if;
end;
$$;

create or replace function public.admin_stats(p_days integer)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Amsterdam')::date;
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_from date := v_today - v_days + 1;
  v_first date := (select min(day) from public.stats);
begin
  perform private.require_admin();
  return jsonb_build_object(
    'first_day', v_first,
    'days', (
      select jsonb_agg(jsonb_build_object(
        'day', d::date,
        'visits', coalesce(b.total, 0),
        'instagram', coalesce(i.total, 0)
      ) order by d)
      from generate_series(v_from::timestamp, v_today::timestamp, interval '1 day') d
      left join public.stats b on b.day = d::date and b.metric = 'bezoek' and b.detail = 'totaal'
      left join public.stats i on i.day = d::date and i.metric = 'actie' and i.detail = 'instagram'
    ),
    'totals', coalesce((
      select jsonb_object_agg(metric, details) from (
        select metric, jsonb_object_agg(detail, total) as details from (
          select metric, detail, sum(total) as total from public.stats
          where day between v_from and v_today group by metric, detail
        ) per_detail group by metric
      ) per_metric
    ), '{}'::jsonb),
    -- Alleen vergelijken als er over de hele vorige periode is geteld.
    'previous_visits', case when v_first <= v_from - v_days then (
      select coalesce(sum(total), 0) from public.stats
      where metric = 'bezoek' and day >= v_from - v_days and day < v_from
    ) end
  );
end;
$$;

revoke all on function private.add_stat(text, text) from public, anon, authenticated;
revoke all on function public.count_visit(text, text, text) from public, anon, authenticated;
revoke all on function public.count_action(text) from public, anon, authenticated;
revoke all on function public.admin_stats(integer) from public, anon, authenticated;
grant execute on function public.count_visit(text, text, text) to anon, authenticated;
grant execute on function public.count_action(text) to anon, authenticated;
grant execute on function public.admin_stats(integer) to authenticated;

commit;

select count(*) as beheerfuncties from pg_proc
where pronamespace = 'public'::regnamespace and proname like 'admin\_%';
