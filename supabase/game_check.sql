-- Rules and cheating checks. Leaves nothing behind: everything is rolled back.
-- psql "$DATABASE_URL" -f supabase/game_check.sql
\set ON_ERROR_STOP on
begin;
create function pg_temp.act(who int) returns void language sql as $$
 select set_config('request.jwt.claims',json_build_object('sub',('00000000-0000-4000-8000-00000000000'||who)::uuid,'role','authenticated')::text,true) $$;
create function pg_temp.fails(command text,message text) returns void language plpgsql as $$
begin
 begin execute command;
 exception when others then
 if sqlerrm not like message then raise exception 'Expected "%", got "%"',message,sqlerrm;end if;return;
 end;
 raise exception 'Should have failed: %',command;
end $$;
-- Pretends the last check-in was some seconds ago, then checks in.
create function pg_temp.beat(who int,ago int,x numeric,z numeric,activity text default null,inputs int default 5,partners uuid[] default '{}') returns jsonb language plpgsql as $$
begin
 perform pg_temp.act(who);
 update game.players set seen=clock_timestamp()-make_interval(secs=>ago),arrives=arrives-make_interval(secs=>ago) where id=auth.uid();
 return public.game_beat(x,z,activity,inputs,partners);
end $$;
create function pg_temp.want(ok boolean,label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAILED: %',label;end if;raise notice 'ok: %',label;end $$;
insert into auth.users(id,email,email_confirmed_at) select ('00000000-0000-4000-8000-00000000000'||n)::uuid,'check'||n||'@example.test',case when n<9 then now() end from unnest(array[1,2,3,4,5,9]) n;

do $test$
declare v jsonb; w jsonb; r text; f regprocedure; key uuid; i int;
begin
 -- Access
 foreach r in array array['anon','authenticated'] loop
 perform pg_temp.want(not has_schema_privilege(r,'game','USAGE'),r||' cannot open the game tables');
 for f in select oid::regprocedure from pg_proc where pronamespace='game'::regnamespace loop
 if has_function_privilege(r,f,'EXECUTE') then raise exception 'Exposed %',f;end if;end loop;
 end loop;
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname ~ '^game_' loop
 if has_function_privilege('anon',f,'EXECUTE') then raise exception 'Open to signed-out visitors: %',f;end if;end loop;
 perform pg_temp.want(not exists(select 1 from pg_class where relnamespace='game'::regnamespace and relkind='r' and not relrowsecurity),'row security on every table');
 perform set_config('request.jwt.claims','',true);
 perform pg_temp.fails('select public.game_me()','Sign in first');
 perform pg_temp.act(9);
 perform pg_temp.fails('select public.game_me()','Sign in first');

 -- Joining
 perform pg_temp.act(1);
 perform pg_temp.want(public.game_me()->'name'='null','new player has no name yet');
 perform pg_temp.fails('select public.game_beat(0,-5)','Choose a character first');
 perform public.game_join('Asha','{"hair":1}');
 perform pg_temp.want(public.game_join('Asha','{"model":"sana","height":1e300}')->'character'='{"model":"sana"}' and public.game_join('Asha','{"model":{"a":1}}')->'character'='{"model":"arjun"}','only known characters are saved');
 perform pg_temp.act(2);
 perform pg_temp.fails($q$select public.game_join('asha','{}')$q$,'Someone already has that name%');
 perform pg_temp.fails($q$select public.game_join('x@y.com','{}')$q$,'Use your real name in English%');
 perform pg_temp.fails($q$select public.game_join('Admin','{}')$q$,'That name is reserved');
 for i in 1..4 loop perform pg_temp.fails(format('select public.game_join(%L,''{}'')',(array['Owner','The Owner','Staff','Asha CMRTC'])[i]),'That name is reserved');end loop;
 perform pg_temp.fails($q$select public.game_join('A.s.h.a','{}')$q$,'Someone already has that name%');
 for i in 1..10 loop perform pg_temp.fails(format('select public.game_join(%L,''{}'')',(array['0wner','Rahul99','xX_King_Xx','Test','Player','Batman','Naruto','Qwerty','F.u.c.k','Mr Fuck'])[i]),'Use your real name%');end loop;
 for i in 1..14 loop perform pg_temp.want(not game.doubtful(game.real_name((array['Sree Eswar','Kumar Andi','Achutya Reddy','Om','D’Souza','Modi Kumar','Dickson Raj','D''Souza Maria','K. Sai Teja','Abdul-Rahman','Ng Wei','Sai Krishna Reddy Yellareddygari','Shitij Verma','Assam Khan'])[i])),'an ordinary name goes straight in');end loop;
 perform pg_temp.want(game.doubtful('Bcdfg') and game.doubtful('Aaaa') and game.doubtful('Stephen King'),'an odd name waits for an admin');
 insert into auth.identities(user_id,provider,identity_data) values(auth.uid(),'google','{"full_name":"  Checker   A "}');
 perform pg_temp.want(public.game_me()->>'suggested'='Checker A','the Google name is offered before joining');
 for i in 2..5 loop perform pg_temp.act(i);perform public.game_join('Checker '||chr(63+i),'{}');end loop;
 perform pg_temp.fails($q$select public.game_join('Someone New','{}')$q$,'Your name stays the same%');
 perform pg_temp.want(public.game_join('Checker D','{"model":"priya"}')->'character'->>'model'='priya' and public.game_me()->'suggested'='null','a player can change character but not name');

 -- Sport: 5 tokens a minute, and only for time really played on the ground
 perform pg_temp.beat(1,900,-80,-80,'cricket');
 for i in 1..4 loop v:=pg_temp.beat(1,15,-80,-80,'cricket');end loop;
 perform pg_temp.want((v->>'tokens')::int=5 and (v->>'points')::int=1 and (v->>'xp')::int=4 and (v->>'energy')::numeric=98,'a minute of cricket pays 5 tokens');
 for i in 1..30 loop v:=public.game_beat(-80,-80,'cricket',99);end loop;
 perform pg_temp.want((v->>'tokens')::int=5,'rapid check-ins earn nothing');
 for i in 1..8 loop v:=pg_temp.beat(1,15,-80,-80,'cricket',0);end loop;
 perform pg_temp.want((v->>'tokens')::int=5,'idle players earn nothing');
 v:=pg_temp.beat(1,3600,-80,-80,'cricket');
 perform pg_temp.want((v->>'tokens')::int=5,'time away earns nothing');
 for i in 1..10 loop v:=pg_temp.beat(1,10,case i%2 when 0 then -130 else 60 end,-30,'cricket');end loop;
 perform pg_temp.want((v->>'tokens')::int=5 and (v->>'points')::int=1,'teleporting earns nothing');
 for i in 1..10 loop v:=pg_temp.beat(1,15,30,-70,'cricket');end loop;
 perform pg_temp.want((v->>'tokens')::int=5,'cricket inside Block B pays no tokens');
 for i in 1..10 loop v:=pg_temp.beat(1,15,300,-70,'cricket');end loop;
 perform pg_temp.fails('select public.game_beat(''NaN'',0)','Invalid position');
 perform pg_temp.want((v->>'tokens')::int=5 and v->'points'=public.game_me()->'points','outside the campus earns nothing');
 update game.ledger set times=240 where kind='sport' and player=auth.uid();
 for i in 1..9 loop v:=pg_temp.beat(1,15,-80,-80,'cricket');end loop;
 perform pg_temp.want((v->>'tokens')::int=5,'sport stops paying after the daily limit');

 -- Playing on with no energy
 perform pg_temp.act(5);update game.players set energy=0,tired=true where id=auth.uid();
 for i in 1..120 loop v:=pg_temp.beat(5,15,-80,-80,'cricket');end loop;
 perform pg_temp.want((v->>'tokens')::int=0 and (v->>'energy')::numeric=0,'half an hour of cricket with no energy pays no tokens');
 for i in 1..70 loop v:=pg_temp.beat(5,15,-80,-80);end loop;
 perform pg_temp.want((v->>'tired')::boolean,'17 minutes of rest is not enough');
 for i in 1..12 loop v:=pg_temp.beat(5,15,-80,-80);end loop;
 perform pg_temp.want(not (v->>'tired')::boolean,'20 minutes of rest is');
 update game.players set energy=0,tired=true where id=auth.uid();w:=public.game_me();
 for i in 1..84 loop v:=pg_temp.beat(5,15,-80,-80,null,0);end loop;
 perform pg_temp.want(not (v->>'tired')::boolean and v->'points'=w->'points' and v->'xp'=w->'xp' and v->'tokens'=w->'tokens','sitting still for 21 minutes is rest and pays nothing');
 update game.players set energy=100,seconds='{}',points=0,xp=0 where id=auth.uid();delete from game.ledger where player=auth.uid();

 -- Levels, gym and energy
 for i in 1..10 loop v:=pg_temp.beat(2,15,-100,-170,'weights');end loop;
 perform pg_temp.want((v->'stats'->>'strength')::numeric=0 and (v->>'level')::int=1,'gym pays nothing at level 1');
 perform game.pay(auth.uid(),'test','xp',1,20,0,50);
 for i in 1..5 loop v:=pg_temp.beat(2,15,-100,-170,'weights');end loop;
 perform pg_temp.want((v->'stats'->>'strength')::numeric=0 and (v->>'level')::int=2,'gym pays nothing at level 2');
 perform game.pay(auth.uid(),'test','xp',1,0,0,150);
 for i in 1..5 loop v:=pg_temp.beat(2,15,-100,-170,'weights');end loop;
 perform pg_temp.want((v->>'level')::int=3 and (v->'stats'->>'strength')::numeric>=.5,'level 3 trains strength in the gym');
 update game.players set energy=0 where id=auth.uid();
 w:=v;
 for i in 1..3 loop v:=pg_temp.beat(2,15,-100,-170);end loop;
 perform pg_temp.want((v->>'energy')::numeric>0,'rest brings energy back');

 -- Playing together
 update game.players set xp=200 where id in('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005');
 for i in 1..5 loop
 w:=pg_temp.beat(5,15,-100,-170,'weights',5,array['00000000-0000-4000-8000-000000000004']::uuid[]);
 v:=pg_temp.beat(4,15,-101,-170,'spot',5,array['00000000-0000-4000-8000-000000000005']::uuid[]);end loop;
 perform pg_temp.want((v->>'xp')::int=206 and (v->>'points')::int=2 and (v->>'energy')::numeric=100,'helping a lifter pays 6 xp and 2 points a minute');
 perform pg_temp.want((w->>'xp')::int=206,'a helper is not a lifting partner');
 update game.players set seconds='{}' where id='00000000-0000-4000-8000-000000000004';
 for i in 1..4 loop v:=pg_temp.beat(4,15,-101,-170,'spot',5,array['00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003']::uuid[]);end loop;
 perform pg_temp.want((v->>'xp')::int=207,'helping nobody pays only campus time');
 update game.players set seconds='{}',xp=xp-206 where id='00000000-0000-4000-8000-000000000005';
 for i in 1..4 loop perform pg_temp.beat(5,15,-100,-170,'weights');
 v:=pg_temp.beat(4,15,-101,-170,'spot',5,array['00000000-0000-4000-8000-000000000005']::uuid[]);end loop;
 perform pg_temp.want((v->>'xp')::int=208,'a partner below the gym level does not count');
 update game.players set xp=xp+206 where id='00000000-0000-4000-8000-000000000005';
 for i in 1..5 loop
 perform pg_temp.beat(5,15,-36,-140,'basketball',5,array['00000000-0000-4000-8000-000000000004']::uuid[]);
 v:=pg_temp.beat(4,15,-38,-140,'basketball',5,array['00000000-0000-4000-8000-000000000005']::uuid[]);end loop;
 perform pg_temp.want((v->>'xp')::int=214 and (v->>'tokens')::int=5 and (v->>'points')::int=6,'basketball together pays half as much xp again');
 update game.players set seconds='{}' where id in('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005');
 for i in 1..5 loop
 perform pg_temp.beat(5,20,-80,-80,'cricket',5,array['00000000-0000-4000-8000-000000000004']::uuid[]);
 v:=pg_temp.beat(4,15,-80,-98.1,'cricket',5,array['00000000-0000-4000-8000-000000000005']::uuid[]);end loop;
 perform pg_temp.want(exists(select 1 from game.ledger l where l.player=auth.uid() and l.ref='cricket+team'),'cricket partners a pitch apart are a team');
 update game.players set xp=xp-200 where id in('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000005');

 -- Canteen
 perform pg_temp.fails($q$select public.game_buy('chai')$q$,'Go to the canteen%');
 update game.players set energy=10 where id=auth.uid();
 perform pg_temp.beat(2,15,-35,-215);
 update game.players set energy=10 where id=auth.uid();
 v:=public.game_buy('dosa');
 perform pg_temp.want((v->>'tokens')::int=8 and (v->>'energy')::numeric=45,'dosa costs 12 and restores 35');
 perform pg_temp.fails($q$select public.game_buy('biryani')$q$,'You need 25 tokens');
 perform pg_temp.fails($q$select public.game_buy('gold')$q$,'That is not on the menu');

 -- Chores
 perform pg_temp.want(jsonb_array_length(v->'chores')=4 and (select count(distinct c->>'id') from jsonb_array_elements(v->'chores') c)=4,'the server picks four different chores');
 update game.picks set chores='{pick-litter,sweep-corridor,check-lamps,pin-notices}' where player=auth.uid();
 perform pg_temp.fails($q$select public.game_chore_start('water-plants')$q$,'That chore is not on your list%');
 perform pg_temp.fails($q$select public.game_chore_start('sweep-corridor')$q$,'Go to the right place%');
 perform pg_temp.fails($q$select public.game_chore('pick-litter')$q$,'Start the chore first');
 perform public.game_chore_start('pick-litter');
 perform pg_temp.fails($q$select public.game_chore('pick-litter')$q$,'The work is not finished yet');
 update game.players set chore_at=chore_at-interval '6 seconds' where id=auth.uid();
 v:=public.game_chore('pick-litter');
 perform pg_temp.want(v->'choresToday'->>'pick-litter'='1','a chore pays after the work is done');
 perform pg_temp.fails($q$select public.game_chore('pick-litter')$q$,'That chore is not on your list%');
 update game.picks set done='{}' where player=auth.uid();
 update game.ledger set times=5 where kind='chore';
 perform pg_temp.fails($q$select public.game_chore_start('pick-litter')$q$,'You have done%');

 -- Finishing the list brings a new one, and only chores with something left to earn
 update game.picks set done='{sweep-corridor,check-lamps,pin-notices}' where player=auth.uid();
 v:=public.game_me();
 perform pg_temp.want((select count(*) from jsonb_array_elements(v->'chores') c where (c->>'done')::boolean)=3,'finished chores show as done');
 update game.picks set done=chores where player=auth.uid();
 v:=public.game_me();
 perform pg_temp.want(jsonb_array_length(v->'chores')=4 and (v->'chores')::text !~ '(pick-litter|sweep-corridor|check-lamps|pin-notices)','a finished list is replaced by different chores');
 update game.picks set chores='{pick-litter,sweep-corridor,check-lamps,pin-notices}',campus_day=campus_day-1 where player=auth.uid();
 perform pg_temp.want((public.game_me()->'chores')::text !~ '(pick-litter|sweep-corridor|check-lamps|pin-notices)','a new campus day brings new chores');
 update game.picks set chores='{sweep-corridor,check-lamps}',campus_day=campus_day-1 where player=auth.uid();
 update game.players set chore='check-lamps',chore_at=clock_timestamp() where id=auth.uid();
 perform pg_temp.want((public.game_me()->'chores')::text like '%check-lamps%','work under way stays on the list');
 update game.players set chore=null where id=auth.uid();
 perform pg_temp.act(5);
 for i in 1..40 loop update game.picks set campus_day=campus_day-1 where player=auth.uid();
 perform pg_temp.want((public.game_me()->'chores')::text !~ '(arrange-books|rack-weights|set-chairs)','no chore behind a locked door');end loop;
 perform pg_temp.act(2);
 update game.picks set chores='{sweep-corridor,check-lamps}',done='{}',campus_day=floor(extract(epoch from clock_timestamp())/900) where player=auth.uid();

 -- Clothes, and three changes
 perform pg_temp.want(public.game_look('{"model":"meera","top":"#FF0000","bottom":"red;","x":1,"cap":"none","glasses":"sun","bag":"bomb","hair":"#00ff00"}')->'character'='{"model":"meera","top":"#ff0000","glasses":"sun","hair":"#00ff00"}','only known looks and plain colours are kept');
 v:=public.game_me();
 perform pg_temp.want(public.game_look(v->'character')->'changesLeft'=v->'changesLeft','saving the same look costs nothing');
 update game.players set looks_changed=0 where id=auth.uid();
 for i in 1..3 loop v:=public.game_look(jsonb_build_object('model','meera','top','#00000'||i));end loop;
 perform pg_temp.want((v->>'changesLeft')::int=0,'three changes are allowed');
 perform pg_temp.fails($q$select public.game_look('{"model":"sana"}')$q$,'You have used all three%');
 perform pg_temp.fails(format('select public.game_join(%L,''{"model":"sana"}'')',v->>'name'),'You have used all three%');

 -- Remembrance board
 perform pg_temp.want(public.game_leave_mark(E'  Batch\n of   2027 ','#FFAA00') @> '{"slot":0,"text":"Batch of 2027","color":"#ffaa00","mine":true,"model":"meera"}','a mark is saved');
 perform pg_temp.fails($q$select public.game_leave_mark('again','#ffaa00')$q$,'You have already left%');
 perform pg_temp.act(5);
 perform pg_temp.fails($q$select public.game_leave_mark(' ','#ffaa00')$q$,'Write 1 to 60%');
 perform pg_temp.fails(format('select public.game_leave_mark(%L,''#ffaa00'')',repeat('a',61)),'Write 1 to 60%');
 perform pg_temp.fails($q$select public.game_leave_mark('hi','red')$q$,'Choose a colour');
 perform pg_temp.fails($q$select public.game_leave_mark('F u c k','#ffaa00')$q$,'Keep it kind%');
 perform pg_temp.fails($q$select public.game_leave_mark('chutiya gandu','#ffaa00')$q$,'Keep it kind%');
 perform pg_temp.fails(format('select public.game_leave_mark(%L,''#ffaa00'')',chr(12644)||chr(10240)),'Write %');
 perform pg_temp.fails($q$select public.game_admin_mark(0,false)$q$,'Admins only');
 perform pg_temp.want((public.game_leave_mark('Hello','#112233')->>'slot')::int=1 and jsonb_array_length(public.game_marks())=2,'each player gets the next place');
 insert into game.admins values('00000000-0000-4000-8000-000000000004');perform pg_temp.act(4);
 perform public.game_admin_mark(0,false);
 perform pg_temp.want(jsonb_array_length(public.game_marks())=2,'an admin still sees a hidden mark');
 perform pg_temp.act(5);perform pg_temp.want(jsonb_array_length(public.game_marks())=1,'a hidden mark is gone for others');
 perform pg_temp.act(2);perform pg_temp.fails($q$select public.game_leave_mark('again','#ffaa00')$q$,'You have already left%');
 perform pg_temp.act(4);perform public.game_admin_mark(0,true);
 delete from game.admins where id=auth.uid();delete from game.admin_log;delete from game.marks;
 insert into game.marks(slot,player,text,color) values(259,'00000000-0000-4000-8000-000000000002','last plate','#112233');
 perform pg_temp.act(4);perform pg_temp.fails($q$select public.game_leave_mark('one more','#112233')$q$,'The garden wall is full');
 delete from game.marks;
 perform pg_temp.act(2);

 -- Instant jumps
 perform public.game_beat(30,-30,null,5);
 perform pg_temp.fails($q$select public.game_chore_start('sweep-corridor')$q$,'You are not there yet');
 perform public.game_beat(-35,-215,null,5);
 perform pg_temp.fails($q$select public.game_buy('chai')$q$,'You are not there yet');
 for i in 1..60 loop perform public.game_beat(-35,-215+i*3,null,5);end loop;
 perform pg_temp.fails($q$select public.game_paint('wall-gate','{}')$q$,'You are not there yet');
 perform pg_temp.beat(2,40,-35,-10);
 perform pg_temp.beat(2,40,-35,-10);
 perform pg_temp.want((select arrives<=clock_timestamp() from game.players where id=auth.uid()),'waiting as long as the walk clears a jump');

 -- Leaderboard
 v:=public.game_leaderboard();
 perform pg_temp.want(jsonb_array_length(v)=5 and v::text not like '%example.test%','leaderboard has no emails');

 -- Graffiti
 perform pg_temp.fails($q$select public.game_paint('wall-gate','{"strokes":[{"color":"#ff0000","size":0.02,"points":[[0,0]]}]}')$q$,'Go to the wall to paint it');
 perform pg_temp.beat(2,40,24,-4);
 perform pg_temp.fails($q$select public.game_paint('wall-gate','{"strokes":[{"color":"red;","size":0.02,"points":[]}]}')$q$,'Invalid drawing');
 perform pg_temp.fails($q$select public.game_paint('wall-gate','{"strokes":[{"color":"#ff0000","size":0.02,"points":[[5,0]]}]}')$q$,'Invalid drawing');
 perform pg_temp.fails($q$select public.game_paint('wall-gate','{"strokes":[{"color":"#ff0000","size":1e300,"points":[[0,0]]}]}')$q$,'Invalid drawing');
 perform pg_temp.fails($q$select public.game_paint('wall-gate','{"strokes":[{"color":"#ff0000","size":-5,"points":[[0,0]]}]}')$q$,'Invalid drawing');
 perform pg_temp.fails($q$select public.game_paint('wall-gate','{"strokes":[{"color":"#ff0000","size":0.02,"points":[]}]}')$q$,'Invalid drawing');
 perform pg_temp.fails($q$select public.game_paint('wall-east','{"strokes":[{"color":"#ff0000","size":0.02,"points":[[0,0]]}]}')$q$,'Go to the wall to paint it');
 perform pg_temp.fails($q$select public.game_paint('roof','{"strokes":[{"color":"#ff0000","size":0.02,"points":[[0,0]]}]}')$q$,'You cannot paint there');
 key:=(public.game_paint('wall-gate','{"strokes":[{"color":"#ff0000","size":0.02,"points":[[0,0],[1,0.5]]}]}')->>'id')::uuid;
 for i in 3..5 loop perform pg_temp.act(i);perform public.game_report(key,'rude');end loop;
 perform pg_temp.want(public.game_graffiti('wall-gate')='[]','three reports hide a drawing');

 -- Admins
 perform pg_temp.fails('select public.game_admin()','Admins only');
 perform pg_temp.fails($q$select public.game_admin_player('00000000-0000-4000-8000-000000000001','ban','x')$q$,'Admins only');
 if not exists(select 1 from game.admins where owner) then perform game.make_owner('check3@example.test');
 else insert into game.admins values('00000000-0000-4000-8000-000000000003',true);end if;
 perform pg_temp.act(3);
 perform public.game_admin_graffiti(key,true);
 perform pg_temp.want(jsonb_array_length(public.game_graffiti('wall-gate'))=1,'admin can restore a drawing');
 perform pg_temp.want(jsonb_array_length(public.game_admin_wall('wall-gate'))=1,'admin sees every drawing on a wall');
 insert into game.graffiti(player,wall,art,painted) select p.id,'wall-court','{"strokes":[]}',clock_timestamp()-make_interval(hours=>g) from game.players p,generate_series(1,100) g where p.status='active' and p.name ~ '^(Asha|Checker [A-D])$';
 perform pg_temp.want(jsonb_array_length(public.game_graffiti('wall-court'))=500,'500 drawings on one wall all load');
 perform pg_temp.want(jsonb_array_length(public.game_graffiti('wall-court',(extract(epoch from clock_timestamp()-interval '90 minutes')*1000)::numeric))=5,'only newer drawings load when asked');
 perform pg_temp.act(2);
 delete from game.graffiti where player=auth.uid() and painted>clock_timestamp()-interval '1 day';
 perform pg_temp.fails($q$select public.game_paint('wall-gate','{"strokes":[{"color":"#ff0000","size":0.02,"points":[[0,0]]}]}')$q$,'You already have 10%');
 perform pg_temp.act(3);
 perform pg_temp.fails($q$select public.game_admin_player('00000000-0000-4000-8000-000000000001','ban','')$q$,'Give a reason');
 update game.graffiti set painted=clock_timestamp()-interval '7 days 1 second' where id=key;
 perform pg_temp.want(public.game_graffiti('wall-gate')='[]','walls are clean after 7 days');
 perform pg_temp.fails($q$select public.game_admin_player('00000000-0000-4000-8000-000000000001','ban','')$q$,'Give a reason');
 perform public.game_admin_player('00000000-0000-4000-8000-000000000001','ban','Rude names');
 perform pg_temp.fails($q$select public.game_admin_player('00000000-0000-4000-8000-000000000001','kick','x')$q$,'Only someone%');
 perform pg_temp.act(1);
 perform pg_temp.want(public.game_me()->>'status'='banned','banned player is told');
 perform pg_temp.fails('select public.game_beat(0,-5)','An admin removed you%');
 perform pg_temp.fails($q$select public.game_join('Fresh','{}')$q$,'An admin removed you%');
 perform pg_temp.act(3);
 perform public.game_admin_player('00000000-0000-4000-8000-000000000001','allow');
 perform public.game_admin_player('00000000-0000-4000-8000-000000000004','kick','Take a break');
 perform pg_temp.act(4);
 perform pg_temp.want(public.game_me()->>'status'='kicked','kicked player is told');
 update game.players set kicked_until=clock_timestamp() where id=auth.uid();
 perform pg_temp.want(public.game_beat(0,-5)->>'status'='active','a kick ends by itself');
 perform pg_temp.act(3);
 perform public.game_admin_player('00000000-0000-4000-8000-000000000004','make admin');
 perform pg_temp.act(4);
 perform pg_temp.fails($q$select public.game_admin_player('00000000-0000-4000-8000-000000000003','ban','x')$q$,'Remove their admin role first');
 perform public.game_admin_rename('00000000-0000-4000-8000-000000000005','Checker Dee');
 perform pg_temp.want((select p.name from game.players p where p.id='00000000-0000-4000-8000-000000000005')='Checker Dee','an admin can correct a name');
 perform pg_temp.fails($q$select public.game_admin_rename('00000000-0000-4000-8000-000000000005','Asha')$q$,'Someone already has that name%');
 perform pg_temp.fails($q$select public.game_admin_erase('00000000-0000-4000-8000-000000000005','Checker Dee')$q$,'Admins only');
 perform pg_temp.act(5);
 perform pg_temp.fails($q$select public.game_admin_rename('00000000-0000-4000-8000-000000000005','Checker D')$q$,'Admins only');
 update game.players set seen=clock_timestamp()-interval '2 days' where id='00000000-0000-4000-8000-000000000002';
 perform pg_temp.want((select not (q->>'online')::boolean and (q->>'last')::numeric<extract(epoch from now()-interval '1 day')*1000 from jsonb_array_elements(public.game_leaderboard()) q where q->>'name'='Checker A'),'people who are away stay on the leaderboard');
 perform pg_temp.want(public.game_leaderboard()::text not like '%example.test%','the leaderboard never shows an email');
 perform pg_temp.act(4);
 perform pg_temp.fails($q$select public.game_admin_player('00000000-0000-4000-8000-000000000005','make admin')$q$,'Admins only');
 perform pg_temp.want(not (select bool_or((q->>'mismatch')::boolean) from jsonb_array_elements(public.game_admin('check')->'players') q),'every balance matches its history');
 update game.players set tokens=9999 where id='00000000-0000-4000-8000-000000000005';
 perform pg_temp.want((select bool_or((q->>'mismatch')::boolean) from jsonb_array_elements(public.game_admin('check5')->'players') q),'a hand-edited balance is flagged');
 perform public.game_admin_approval(true);
 insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-4000-8000-000000000006','check6@example.test',now());
 perform pg_temp.act(6);
 perform pg_temp.want(public.game_join('Newcomer','{}')->>'status'='pending','approval mode holds new players');
 perform pg_temp.act(3);
 perform pg_temp.fails($q$select public.game_admin_erase('00000000-0000-4000-8000-000000000005','Wrong')$q$,'Type the name%');
 insert into game.admin_log(admin,action,target) values(auth.uid(),'ban','Checker Dee Kumar'),(auth.uid(),'new event','Checker Dee');
 -- The opened map, the last spot and secrets
 perform pg_temp.act(2);
 perform pg_temp.want(public.game_explored()->'cells'='null' and public.game_explored()->'finds'='[]','nobody starts with an open map');
 perform public.game_explore(rpad('11',2112,'0'));
 perform pg_temp.want(public.game_explore(lpad('1',2112,'0'))#>>'{}'='11'||lpad('1',2110,'0'),'the map only ever opens');
 perform public.game_explore(repeat('0',2112));
 perform pg_temp.want(public.game_explored()->>'cells'='11'||lpad('1',2110,'0'),'an empty map closes nothing');
 for i in 1..4 loop perform pg_temp.fails(format('select public.game_explore(%L)',(array['1',repeat('1',2113),repeat('x',2112),null])[i]),'Invalid map');end loop;
 update game.players set x=0,z=-5,seen=clock_timestamp(),arrives=clock_timestamp() where id=auth.uid();
 perform pg_temp.fails($q$select public.game_find('pump-room')$q$,'There is nothing here');
 update game.players set x=26,z=-131,seen=clock_timestamp()-interval '2 minutes' where id=auth.uid();
 perform pg_temp.fails($q$select public.game_find('pump-room')$q$,'You are not there yet');
 update game.players set seen=clock_timestamp() where id=auth.uid();
 perform pg_temp.fails($q$select public.game_find('other')$q$,'There is nothing here');
 perform public.game_find('pump-room');
 perform pg_temp.want(public.game_find('pump-room')='["pump-room"]' and public.game_explored()->'finds'='["pump-room"]' and (public.game_explored()->>'x')::numeric=26,'a secret is found once, beside it, and kept with the last spot');
 perform pg_temp.act(5);
 perform public.game_explore(repeat('1',2112));
 perform pg_temp.want(public.game_explored()->'finds'='[]' and (select e.cells::text from game.explored e where e.player='00000000-0000-4000-8000-000000000002')<>repeat('1',2112),'maps and secrets belong to one player');
 perform pg_temp.act(3);
 perform public.game_admin_erase('00000000-0000-4000-8000-000000000005','Checker Dee');
 perform pg_temp.want(not exists(select 1 from auth.users where id='00000000-0000-4000-8000-000000000005') and not exists(select 1 from game.players where name='Checker Dee')
 and not exists(select 1 from game.explored e where e.player='00000000-0000-4000-8000-000000000005')
 and (select array_agg(l.action||' '||l.target order by l.id) from game.admin_log l where l.target||l.reason ~ 'Checker D')=array['ban Checker Dee Kumar','new event Checker Dee'],'the owner can erase a player for good, and only their rows');
 perform pg_temp.act(5);
 perform pg_temp.fails('select public.game_me()','Sign in first');
end $test$;
rollback;
