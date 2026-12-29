-- Checks for cycles. Everything is rolled back.
\set ON_ERROR_STOP on
begin;
create function pg_temp.act(who int) returns uuid language sql as $$
 select (set_config('request.jwt.claims',json_build_object('sub',('00000000-0000-4000-8000-0000000000'||lpad(who::text,2,'0'))::uuid,'role','authenticated')::text,true)::jsonb->>'sub')::uuid $$;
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
create function pg_temp.save(d text) returns jsonb language sql as $$ select public.game_save_cycle(d::jsonb) $$;
create function pg_temp.mine(l jsonb) returns jsonb language sql as $$ select e from jsonb_array_elements(l) e where (e->>'mine')::boolean $$;
insert into auth.users(id,email,email_confirmed_at) select ('00000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid,'cycle'||n||'@example.test',now() from generate_series(1,60) n;
do $$
declare v jsonb; good text:='{"style":"roadster","frame":"#C8202F","trim":"#f4f4f0","seat":"#111111","extras":["bottle","basket","rocket"],"x":"<b>"}';
begin
 perform pg_temp.act(1);
 perform pg_temp.fails('select public.game_cycles()','Choose a character first');
 for n in 1..52 loop
 perform pg_temp.act(n);perform public.game_join('Rider '||initcap(translate(left(md5(n::text),8),'0123456789','ghijklmnop')),'{}');
 end loop;
 perform pg_temp.act(1);
 perform pg_temp.want(public.game_cycles()='[]','nobody has a cycle at first');
 perform pg_temp.fails(format('select public.game_save_cycle(%L)',good),'You can design your own cycle from level 2');
 update game.players set xp=50,status='active';
 v:=pg_temp.mine(pg_temp.save(good));
 perform pg_temp.want((v->>'slot')::int=0 and v->'design'='{"style":"roadster","frame":"#c8202f","trim":"#f4f4f0","seat":"#111111","extras":["basket","bottle"]}','level 2 saves a design, gets a place, and unknown things are dropped');
 perform pg_temp.fails(format('select public.game_save_cycle(%L)',replace(good,'roadster','mountain')),'That opens at level 3');
 perform pg_temp.fails(format('select public.game_save_cycle(%L)',replace(good,'rocket','glow')),'That opens at level 4');
 perform pg_temp.fails(format('select public.game_save_cycle(%L)',replace(good,'roadster','tank')),'Choose a cycle');
 perform pg_temp.fails(format('select public.game_save_cycle(%L)',replace(good,'#111111','red;')),'Choose a colour');
 perform pg_temp.fails('select public.game_save_cycle(null)','Choose a cycle');
 perform pg_temp.fails('select public.game_save_cycle(''[]'')','Choose a cycle');
 update game.players set xp=450 where id=auth.uid();
 v:=pg_temp.mine(pg_temp.save(replace(replace(good,'rocket','glow'),'roadster','mountain')));
 perform pg_temp.want((v->>'slot')::int=0 and v->'design'->>'style'='mountain' and v->'design'->'extras' ? 'glow','higher levels open more, and the place stays');
 for n in 2..51 loop perform pg_temp.act(n);v:=pg_temp.save(good);end loop;
 perform pg_temp.want(jsonb_array_length(v)=51 and pg_temp.mine(v)->'slot'='null','a full stand still saves the design');
 perform pg_temp.want((select count(distinct slot)=50 from game.cycles),'50 different places');
 update game.players set seen=clock_timestamp()-interval '40 days' where id=pg_temp.act(7);
 perform pg_temp.act(51);v:=pg_temp.save(good);
 perform pg_temp.want((pg_temp.mine(v)->>'slot')::int=6 and (select slot is null from game.cycles where player='00000000-0000-4000-8000-000000000007'),'a place unused for 30 days passes on');
 update game.players set status='banned' where id=pg_temp.act(3);
 perform pg_temp.fails('select public.game_cycles()','An admin removed you from the game');
 perform pg_temp.act(1);
 perform pg_temp.want(jsonb_array_length(public.game_cycles())=50,'cycles of banned players are left out');
 perform pg_temp.want(not has_table_privilege('authenticated','game.cycles','select') and not has_function_privilege('anon','public.game_cycles()','execute')
 and has_function_privilege('authenticated','public.game_save_cycle(jsonb)','execute') and not has_function_privilege('authenticated','game.cycle_list(uuid)','execute'),'only the two functions are open, and only after signing in');
end $$;
rollback;
