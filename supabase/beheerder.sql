-- Maakt jouw account beheerder. Voer dit uit nadat je het account in Supabase hebt aangemaakt.
-- Vervang het adres hieronder in de SQL Editor. Zet je echte adres niet in dit bestand: de repo is openbaar.

insert into public.admins (user_id)
select id from auth.users where lower(email) = lower('JOUW-EMAILADRES')
on conflict do nothing;

-- Hier moet precies 1 staan.
select count(*) as aantal_beheerders from public.admins;
