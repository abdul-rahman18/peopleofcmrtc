-- Football goal rewards. Leaves nothing behind: everything is rolled back.
-- psql "$DATABASE_URL" -f supabase/goals_check.sql
\set ON_ERROR_STOP on
begin;
create function pg_temp.fails(message text) returns void language plpgsql as $$
begin
 begin perform public.game_goal();
 exception when others then
 if sqlerrm not like message then raise exception 'Expected "%", got "%"',message,sqlerrm;end if;raise notice 'ok: %',message;return;
 end;
 raise exception 'Should have failed: %',message;
end $$;
insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-4000-8000-000000000001','goal-check@example.test',now());
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $test$
declare v jsonb;
begin
 if has_function_privilege('anon','public.game_goal()','execute') then raise exception 'FAILED: anon can claim goals';end if;
 perform public.game_join('Goal Check','{"model":"arjun"}');
 perform pg_temp.fails('You are not there yet');
 update game.players set seen=clock_timestamp(),arrives=clock_timestamp(),x=0,z=-5,activity='football' where id=auth.uid();
 perform pg_temp.fails('Score on the football pitch');
 update game.players set x=-49,z=-40,activity='campus' where id=auth.uid();
 perform pg_temp.fails('Score on the football pitch');
 update game.players set activity='football',tired=true where id=auth.uid();
 perform pg_temp.fails('You are too tired%');
 update game.players set tired=false where id=auth.uid();
 v:=public.game_goal();
 if (v->>'tokens')::int<>10 or (v->>'points')::int<>3 then raise exception 'FAILED: pay was %',v;end if;
 perform pg_temp.fails('Goal rewards are at least%');
 for i in 2..15 loop
 update game.players set goal_at=clock_timestamp()-interval '11 seconds' where id=auth.uid();
 v:=public.game_goal();
 end loop;
 update game.players set goal_at=clock_timestamp()-interval '11 seconds' where id=auth.uid();
 perform pg_temp.fails('You have had all 15%');
 if (v->>'tokens')::int<>150 or (v->>'points')::int<>45 then raise exception 'FAILED: day total was %',v;end if;
 raise notice 'ok: 15 goals paid 150 tokens and 45 points';
end $test$;
rollback;
