-- Checks the members room. Everything is rolled back.
-- psql "$DATABASE_URL" -f supabase/members_check.sql
\set ON_ERROR_STOP on
begin;
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000000000'||n)::uuid $$;
create function pg_temp.act(who int) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',pg_temp.id(who),'role','authenticated')::text,true) $$;
create function pg_temp.fails(command text,message text) returns void language plpgsql as $$
begin
 begin execute command;
 exception when others then
 if sqlerrm not like message then raise exception 'Expected "%", got "%"',message,sqlerrm;end if;return;
 end;
 raise exception 'Should have failed: %',command;
end $$;
create function pg_temp.want(ok boolean,label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAILED: %',label;end if;raise notice 'ok: %',label;end $$;
insert into auth.users(id,email,email_confirmed_at) select pg_temp.id(n),'check'||n||'@example.test',now() from generate_series(1,5) n;
do $test$
declare n int; free int; taken int:=(select count(*) from game.seats); f text; r text;
begin
 for n in 1..4 loop perform pg_temp.act(n);perform public.game_join('Checker '||chr(64+n),'{}');end loop;
 insert into game.admins values(pg_temp.id(1),true);
 select min(q) into free from generate_series(0,39) q where not exists(select 1 from game.seats s where s.seat=q);
 perform pg_temp.act(2);
 perform pg_temp.want(not (public.game_seats()->>'member')::boolean,'nobody starts as a member');
 perform pg_temp.fails(format('select public.game_take_seat(%s)',free),'Only approved members%');
 perform pg_temp.fails('select public.game_admin_members()','Admins only');
 perform pg_temp.fails(format('select public.game_admin_member(%L,true)',pg_temp.id(2)),'Admins only');
 perform pg_temp.fails(format('select public.game_admin_clear_seat(0,%L)',pg_temp.id(2)),'Admins only');
 perform pg_temp.act(1);
 perform pg_temp.fails(format('select public.game_admin_member(%L,true)',pg_temp.id(5)),'That player is gone');
 perform pg_temp.fails(format('select public.game_admin_member(%L,null)',pg_temp.id(2)),'Choose yes or no');
 perform public.game_admin_member(pg_temp.id(2),true);perform public.game_admin_member(pg_temp.id(2),true);
 perform public.game_admin_member(pg_temp.id(3),true);
 perform pg_temp.want((select count(*) from game.admin_log l where l.action='approve member' and l.target='Checker B')=1,'approving twice counts once');
 perform pg_temp.act(2);
 foreach f in array array['-1','40','null'] loop perform pg_temp.fails(format('select public.game_take_seat(%s)',f),'Choose a seat');end loop;
 perform pg_temp.want(exists(select 1 from jsonb_array_elements(public.game_take_seat(free)->'seats') q where (q->>'seat')::int=free and q->>'name'='Checker B' and (q->>'mine')::boolean),'a member writes their own name');
 perform pg_temp.fails(format('select public.game_take_seat(%s)',free),'Your name is already%');
 perform pg_temp.act(3);
 perform pg_temp.fails(format('select public.game_take_seat(%s)',free),'Someone has just taken%');
 perform pg_temp.act(4);
 perform pg_temp.want(jsonb_array_length(public.game_seats()->'seats')=taken+1 and public.game_seats()::text not like '%example.test%','everyone can read the names, without emails');
 perform pg_temp.act(1);
 perform public.game_admin_member(pg_temp.id(2),false);
 perform pg_temp.want(exists(select 1 from jsonb_array_elements(public.game_admin_members()) q where q->>'name'='Checker B' and not (q->>'member')::boolean and (q->>'seat')::int=free),'the name stays after a membership ends');
 perform public.game_admin_rename(pg_temp.id(2),'Checker Bee');
 perform pg_temp.want(public.game_seats()::text like '%Checker Bee%','a corrected name shows on the seat');
 perform pg_temp.fails(format('select public.game_admin_clear_seat(%s,%L)',free,pg_temp.id(3)),'That name is no longer%');
 perform public.game_admin_clear_seat(free,pg_temp.id(2));
 perform pg_temp.act(2);
 perform pg_temp.fails(format('select public.game_take_seat(%s)',free),'Only approved members%');
 perform pg_temp.act(3);perform public.game_take_seat(free);
 perform pg_temp.act(1);perform public.game_admin_player(pg_temp.id(3),'ban','check');
 perform pg_temp.act(3);perform pg_temp.fails('select public.game_seats()','An admin removed you%');
 perform pg_temp.act(4);
 perform pg_temp.want(public.game_seats()::text not like '%Checker C%' and public.game_seats()::text like '%Taken%','a banned name is not shown');
 perform pg_temp.act(1);
 perform public.game_admin_clear_seat(free,pg_temp.id(3));
 perform public.game_admin_erase(pg_temp.id(3),'Checker C');
 perform pg_temp.want(not exists(select 1 from game.admin_log l where l.target like 'Checker C%'),'erasing also clears the room history');
 perform pg_temp.act(5);perform pg_temp.fails('select public.game_seats()','Choose a character first');
 set local role authenticated;
 foreach f in array array['select 1 from game.seats','select 1 from game.members','insert into game.members values(auth.uid())','delete from game.seats','select game.seat_list(null)'] loop perform pg_temp.fails(f,'permission denied%');end loop;
 reset role;
 set local role anon;
 perform pg_temp.fails('select public.game_seats()','permission denied%');
 reset role;
end $test$;
rollback;
