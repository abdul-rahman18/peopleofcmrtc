-- Checks the parkour course. Everything is rolled back.
-- psql "$DATABASE_URL" -f supabase/parkour_check.sql
\set ON_ERROR_STOP on
begin;
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000000000'||n)::uuid $$;
create function pg_temp.act(who int) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',pg_temp.id(who),'role','authenticated')::text,true) $$;
create function pg_temp.fails(command text,message text) returns void language plpgsql as $$
begin
 begin execute command;
 exception when others then
 if sqlerrm not like message then raise exception 'Expected "%", got "%"',message,sqlerrm;end if;raise notice 'ok: %',message;return;
 end;
 raise exception 'Should have failed: %',command;
end $$;
create function pg_temp.want(ok boolean,label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAILED: %',label;end if;raise notice 'ok: %',label;end $$;
-- A straight walk from one checkpoint to the next, a metre or so a point, climbing evenly.
create function pg_temp.walk(point int) returns jsonb language sql as $$
 select jsonb_agg(jsonb_build_array(a.x+(b.x-a.x)*i/k, a.y+(b.y-a.y)*i/k, a.z+(b.z-a.z)*i/k) order by i)
 from game.checkpoints a join game.checkpoints b on b.n=a.n+1,
 lateral (select greatest(3,ceil(sqrt((a.x-b.x)^2+(a.z-b.z)^2)))::int k) s, lateral generate_series(0,s.k) i where b.n=point $$;
-- Pretends the leg began long enough ago.
create function pg_temp.wait() returns void language sql as $$
 update game.players set seen=clock_timestamp(),arrives=clock_timestamp(),x=-115,z=-60 where id=auth.uid();
 update game.climbs set at=clock_timestamp()-interval '60 seconds' where player=auth.uid() $$;
insert into auth.users(id,email,email_confirmed_at) select pg_temp.id(n),'climb'||n||'@example.test',now() from generate_series(1,3) n;
do $test$
declare v jsonb; n int;
begin
 perform pg_temp.want(not has_function_privilege('anon','public.game_climb_point(int,jsonb,boolean)','execute'),'anon cannot climb');
 for n in 1..3 loop perform pg_temp.act(n);perform public.game_join('Climber '||chr(64+n),'{}');end loop;
 insert into game.admins values(pg_temp.id(1),true);
 perform pg_temp.act(2);
 perform pg_temp.fails('select public.game_climb_start()','You are not there yet');
 update game.players set seen=clock_timestamp(),arrives=clock_timestamp(),x=0,z=-5 where id=auth.uid();
 perform pg_temp.fails('select public.game_climb_start()','Go to the parkour%');
 perform pg_temp.wait();
 perform pg_temp.fails($q$select public.game_climb_point(1,'[]',false)$q$,'Start from the first pad');
 v:=public.game_climb_start();
 perform pg_temp.want((v->>'next')::int=1,'started');
 perform pg_temp.wait();
 perform pg_temp.fails($q$select public.game_climb_point(3,pg_temp.walk(3),false)$q$,'Reach the checkpoints in order');
 update game.climbs set at=clock_timestamp() where player=auth.uid();
 perform pg_temp.fails($q$select public.game_climb_point(1,pg_temp.walk(1),false)$q$,'That was too fast%');
 perform pg_temp.wait();
 perform pg_temp.fails($q$select public.game_climb_point(1,'[[-114,-1.62,-52],[-114,-0.12,-65],[-114,-0.12,-65]]',false)$q$,'That climb did not count%');
 perform pg_temp.fails($q$select public.game_climb_point(1,'[[-114,-1.62,-52],[-114,-1.92,-54],[-114,-1.9,-56],[-114,-1.9,-58],[-114,-1.9,-60],[-114,-1.9,-62],[-114,-0.12,-65]]',false)$q$,'That climb did not count%');
 perform pg_temp.fails($q$select public.game_climb_point(1,'[1,2,3]',false)$q$,'That climb did not count');
 v:=public.game_climb_point(1,pg_temp.walk(1),false);
 perform pg_temp.wait(); v:=public.game_climb_point(2,pg_temp.walk(2),false);
 perform pg_temp.wait(); v:=public.game_climb_point(3,pg_temp.walk(3),true);
 perform pg_temp.want((v->>'next')::int=4 and not (v->'done'->>'laptop')::boolean,'a phone finish wins nothing');
 perform pg_temp.wait(); v:=public.game_climb_point(3,pg_temp.walk(3),false);
 perform pg_temp.want((v->'done'->>'laptop')::boolean and (v->'done'->>'place')::int=1,'and can be climbed again on a laptop');
 perform pg_temp.wait();
 perform pg_temp.fails($q$select public.game_climb_point(3,pg_temp.walk(3),false)$q$,'Reach the checkpoints in order');
 -- A phone's browser counts as a phone whatever the page says
 perform pg_temp.act(3); perform pg_temp.wait(); v:=public.game_climb_start();
 perform set_config('request.headers','{"user-agent":"Mozilla/5.0 (iPhone) Mobile"}',true);
 for n in 1..3 loop perform pg_temp.wait(); v:=public.game_climb_point(n,pg_temp.walk(n),false);end loop;
 perform pg_temp.want(not (v->'done'->>'laptop')::boolean,'phone browser');
 perform set_config('request.headers','',true);
 perform pg_temp.fails('select public.game_admin_climbs()','Admins only');
 perform pg_temp.fails(format('select public.game_admin_climb_paid(%L,true)',pg_temp.id(3)),'Admins only');
 perform pg_temp.act(1);
 v:=public.game_admin_climbs();
 perform pg_temp.want(jsonb_array_length(v)=2 and v->0->>'name'='Climber B' and (v->0->>'laptop')::boolean and v->0->>'paid' is null,'admin sees finishers, laptop first');
 perform public.game_admin_climb_paid(pg_temp.id(2),true);
 perform public.game_admin_climb_paid(pg_temp.id(3),true);
 v:=public.game_admin_climbs();
 perform pg_temp.want(v->0->>'paid' is not null and v->1->>'paid' is null,'only a laptop finish can be marked paid');
 -- The same email, erased and finishing again
 delete from game.finishes where player=pg_temp.id(2); delete from game.climbs where player=pg_temp.id(2);
 insert into game.finishes(player,seconds,legs,laptop) values(pg_temp.id(2),60,'[]',true);
 v:=public.game_admin_climbs();
 perform pg_temp.want((v->0->>'paidBefore')::boolean,'a second finish shows it was paid');
 perform pg_temp.fails(format('select public.game_admin_climb_paid(%L,true)',pg_temp.id(2)),'This email has already%');
end $test$;
rollback;
