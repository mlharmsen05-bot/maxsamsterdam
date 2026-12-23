-- 007: telt @maxs.runclub en @maxs.amsterdam apart, en of mensen zich aanmelden na het bekijken van het menu.
-- Dit bestand mag je veilig opnieuw uitvoeren. Onderaan verschijnt "gelukt met menu".

begin;

create or replace function public.count_action(p_action text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_action in ('klik', 'instagram', 'runclub', 'runclub_knop', 'runclub_link', 'amsterdam_link', 'kaart', 'menu',
    'aanmelden', 'op_de_hoogte', 'taal', 'aangemeld', 'te_laat', 'mailinglijst',
    'event_open', 'event_menu', 'menu_knop', 'event_aangemeld', 'aangemeld_na_menu')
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
        'instagram', coalesce(i.total, 0),
        'runclub', coalesce(r.total, 0),
        'amsterdam', coalesce(a.total, 0)
      ) order by d)
      from generate_series(v_from::timestamp, v_today::timestamp, interval '1 day') d
      left join public.stats b on b.day = d::date and b.metric = 'bezoek' and b.detail = 'totaal'
      left join public.stats i on i.day = d::date and i.metric = 'actie' and i.detail = 'instagram'
      left join public.stats r on r.day = d::date and r.metric = 'actie' and r.detail = 'runclub'
      left join public.stats a on a.day = d::date and a.metric = 'actie' and a.detail = 'amsterdam_link'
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

commit;

select 'gelukt met menu' as uitkomst;
