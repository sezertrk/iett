create table iett_live.fleet_single(id int primary key check(id=1), token text default encode(extensions.gen_random_bytes(32),'hex'), attempted timestamptz, frame jsonb, problem text);
alter table iett_live.fleet_single enable row level security;
revoke all on iett_live.fleet_single from anon,authenticated,public;
insert into iett_live.fleet_single(id) values(1);
create function public.iett_fleet() returns jsonb language sql stable security definer set search_path='' as $$ select coalesce(frame,'{}'::jsonb)||jsonb_build_object('error',problem,'attempt',attempted) from iett_live.fleet_single where id=1 $$;
grant execute on function public.iett_fleet() to anon,authenticated;
create or replace function iett_live.fleet_open(t timestamptz) returns boolean language sql stable set search_path='' as $$
select local_ts::time >= case when extract(isodow from local_ts)<=5 then time '04:10' else time '04:20' end from (select t at time zone 'Europe/Istanbul' as local_ts) s $$;
create or replace function public.iett_feed_write(secret text, op text, snapshot jsonb default null, issue text default null) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if op='start' then
 if not iett_live.fleet_open(now()) then return false; end if;
 update iett_live.fleet_single set attempted=now(),problem='Sorgulanıyor' where id=1 and token=secret and (attempted is null or attempted < now()-case when problem is null then interval '50 seconds' when problem='HTTP 429' then interval '1 hour' else interval '5 minutes' end);
 else
 update iett_live.fleet_single set frame=coalesce(snapshot,frame),problem=issue where id=1 and token=secret;
 end if;
 return found;
end $$;
revoke all on function public.iett_feed_write(text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.iett_feed_write(text,text,jsonb,text) to service_role;
select cron.schedule('iett-filo-only','* * * * *',$job$select net.http_post(url:='https://iemlfcanpqpvvwqmpqcx.supabase.co/functions/v1/iett-filo',headers:=jsonb_build_object('x-fleet',token),timeout_milliseconds:=38000) from iett_live.fleet_single where id=1 and iett_live.fleet_open(now()) and (attempted is null or attempted<now()-case when problem is null then interval '50 seconds' when problem='HTTP 429' then interval '1 hour' else interval '5 minutes' end)$job$);
