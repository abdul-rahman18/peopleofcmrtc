-- Checks events, notices, friends and who may post. Everything is rolled back.
-- psql "$DATABASE_URL" -f supabase/events_check.sql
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
-- A post starting and ending this many hours from now.
create function pg_temp.post(kind text,grp text,title text,a numeric,b numeric,more jsonb default '{}') returns jsonb language sql as $$
 select jsonb_build_object('kind',kind,'group',grp,'title',title,'starts',game.ms(clock_timestamp())+a*3600000,'ends',game.ms(clock_timestamp())+b*3600000)
 ||case kind when 'event' then '{"place":"ground","setting":"game"}'::jsonb else '{}' end||more $$;
create function pg_temp.seen(kind text) returns void language sql as $$ select public.game_seen(kind,(public.game_posts()->>'at')::numeric) $$;
create function pg_temp.find(title text) returns jsonb language sql as $$
 select q from jsonb_array_elements(public.game_posts()->'posts') q where q->>'title'=find.title $$;
insert into auth.users(id,email,email_confirmed_at) select pg_temp.id(n),'check'||n||'@example.test',now() from generate_series(1,7) n;
do $test$
declare v jsonb; e uuid; n uuid; i int; r text; f regprocedure; seen numeric;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname ~ '^game_' loop
 if has_function_privilege('anon',f,'EXECUTE') then raise exception 'Open to signed-out visitors: %',f;end if;
 if not has_function_privilege('authenticated',f,'EXECUTE') then raise exception 'Closed to players: %',f;end if;end loop;
 foreach r in array array['anon','authenticated'] loop
 for f in select oid::regprocedure from pg_proc where pronamespace='game'::regnamespace loop
 if has_function_privilege(r,f,'EXECUTE') then raise exception 'Exposed %',f;end if;end loop;end loop;
 perform pg_temp.want(not exists(select 1 from pg_class where relnamespace='game'::regnamespace and relkind='r' and not relrowsecurity),'row security on every table');

 for i in 2..7 loop perform pg_temp.act(i);perform public.game_join('Checker '||chr(63+i),'{}');end loop;
 insert into game.admins(id) values(pg_temp.id(1)); -- an admin without a character
 update game.settings set club_approval=true;

 -- Who may post
 perform pg_temp.act(2);
 perform pg_temp.fails('select public.game_desk()','Ask an admin%');
 perform pg_temp.fails($q$select public.game_post(null,'{}')$q$,'Ask an admin%');
 perform pg_temp.fails($q$select public.game_admin_poster(pg_temp.id(2),'college',true)$q$,'Admins only');
 perform pg_temp.act(1);
 perform public.game_admin_poster(pg_temp.id(2),'robotics',true);
 perform public.game_admin_poster(pg_temp.id(3),'ece',true);
 perform pg_temp.act(2);
 v:=public.game_desk();
 perform pg_temp.want(jsonb_array_length(v->'groups')=1 and not (v->>'admin')::boolean and v->'posters'='[]' and v->'reports'='[]','a club lead sees only their club');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('notice','college','Holiday',0,5))$q$,'You cannot post for this group');

 -- Club event: waits for an admin
 e:=public.game_post(null,pg_temp.post('event','robotics','Robot race',-1,3,'{"capacity":2,"pinned":true,"state":"published"}'));
 perform pg_temp.act(4);
 perform pg_temp.want(pg_temp.find('Robot race') is null,'players do not see it before approval');
 perform pg_temp.fails(format('select public.game_go(%L,true)',e),'This event is no longer on');
 perform pg_temp.act(2);
 v:=public.game_desk()->'posts'->0;
 perform pg_temp.want(v->>'state'='waiting' and not (v->>'pinned')::boolean,'a club event waits and cannot pin itself');
 perform pg_temp.fails(format('select public.game_post_state(%L,''publish'')',e),'Admins only');
 perform pg_temp.act(3);
 perform pg_temp.fails(format('select public.game_post_state(%L,''cancel'',''x'')',e),'Post not found');
 perform pg_temp.fails(format('select public.game_post(%L,pg_temp.post(''event'',''ece'',''Stolen'',1,2))',e),'Post not found');
 perform pg_temp.act(1);
 select (q->>'changed')::numeric into seen from jsonb_array_elements(public.game_desk()->'posts') q where q->>'id'=e::text;
 perform pg_sleep(0.01);
 perform pg_temp.act(2);
 perform public.game_post(e,pg_temp.post('event','robotics','Robot race',-1,3,'{"capacity":2,"body":"New words"}'));
 perform pg_temp.act(1);
 perform pg_temp.fails(format('select public.game_post_state(%L,''publish'','''',%s)',e,seen),'This was changed a moment ago%');
 perform pg_temp.fails(format('select public.game_post_state(%L,''return'','''',%s)',e,(select game.ms(changed) from game.posts where id=e)),'Say what to change');
 perform public.game_post_state(e,'publish','',(select game.ms(changed) from game.posts where id=e));
 perform pg_temp.act(2);
 perform pg_temp.fails(format('select public.game_post(%L,pg_temp.post(''event'',''robotics'',''Swapped'',1,2))',e),'An admin has to change this%');

 -- Signing up and the waitlist
 perform pg_temp.act(4);
 perform pg_temp.want((public.game_news()->>'unread')::int=1 and public.game_news()->'live'->0->>'place'='ground','news shows one unread, live on the ground');
 perform pg_temp.seen('notice');
 perform pg_temp.want((pg_temp.find('Robot race')->>'isNew')::boolean,'loading the list, or reading notices, leaves an event unread');
 perform pg_temp.seen('event');
 perform pg_temp.want(not (pg_temp.find('Robot race')->>'isNew')::boolean,'reading events marks it read');
 perform pg_temp.want((public.game_news()->>'unread')::int=0,'nothing unread afterwards');
 for i in 4..6 loop perform pg_temp.act(i);v:=public.game_go(e,true);v:=public.game_go(e,true);end loop;
 perform pg_temp.want(v->>'mine'='waiting' and (v->>'position')::int=1 and (v->>'going')::int=2 and (v->>'waitlist')::int=1,'the third person waits, and signing up twice counts once');
 perform pg_temp.want(not v?'signups' and v::text not like '%Checker%','players cannot see who signed up');
 perform pg_temp.seen('event');
 perform pg_temp.act(4);perform public.game_go(e,false);
 perform pg_temp.act(6);
 perform pg_temp.want((public.game_news()->>'unread')::int=1 and (pg_temp.find('Robot race')->>'gotPlace')::boolean,'someone who gets a freed place is told');
 perform pg_temp.seen('event');
 perform pg_temp.want((public.game_news()->>'unread')::int=0,'and only once');
 perform pg_temp.want(pg_temp.find('Robot race')->>'mine'='going','a free place goes to the next person');
 perform pg_temp.act(4);v:=public.game_go(e,true);
 perform pg_temp.want(v->>'mine'='waiting','coming back means the end of the line');
 update game.players set status='banned' where id=pg_temp.id(5);
 perform pg_temp.want((pg_temp.find('Robot race')->>'gotPlace')::boolean,'a ban frees the place for the next person');
 update game.players set status='active' where id=pg_temp.id(5);
 perform pg_temp.want(pg_temp.find('Robot race')->>'mine'='going','an unban pushes nobody out');
 perform pg_temp.act(5);v:=public.game_go(e,true);
 perform pg_temp.want(v->>'mine'='waiting','the unbanned player queues again');
 perform pg_temp.seen('event');perform pg_temp.act(1);
 perform public.game_post(e,pg_temp.post('event','robotics','Robot race',-1,3,'{"capacity":3}'));
 perform pg_temp.act(5);
 perform pg_temp.want((pg_temp.find('Robot race')->>'gotPlace')::boolean,'more places reach the waitlist too');
 perform pg_temp.act(2);
 perform pg_temp.want(jsonb_array_length(public.game_desk()->'posts'->0->'signups')=3,'the organiser sees who signed up');
 perform pg_temp.fails(format('select public.game_post_state(%L,''cancel'')',e),'Give a reason%');
 perform public.game_post_state(e,'cancel','Rain');
 perform pg_temp.act(6);
 v:=pg_temp.find('Robot race');
 perform pg_temp.want(v->>'state'='cancelled' and v->>'reason'='Rain' and (v->>'isNew')::boolean,'people who signed up are told why it was cancelled');
 perform pg_temp.want(public.game_news()->'live'='[]','a cancelled event is not live');
 perform pg_temp.act(7);
 perform pg_temp.want(pg_temp.find('Robot race') is null,'others no longer see it');

 -- Notices
 perform pg_temp.act(3);
 n:=public.game_post(null,pg_temp.post('notice','ece','Lab timings',0,24));
 perform public.game_post(null,pg_temp.post('notice','ece','Later notice',5,24));
 perform pg_temp.want((public.game_news()->>'unread')::int=0,'your own notice is not news to you');
 perform pg_temp.act(7);
 perform pg_temp.want(pg_temp.find('Lab timings')->>'by' like 'Electronics%','a department notice goes out at once');
 perform pg_temp.want(pg_temp.find('Later notice') is null,'a planned notice stays hidden until its time');
 update game.posts set starts=clock_timestamp() where title='Later notice';
 perform pg_temp.want((pg_temp.find('Later notice')->>'isNew')::boolean,'and is new when it appears');
 perform pg_temp.fails(format('select public.game_go(%L,true)',n),'This event is no longer on');
 update game.posts set starts=clock_timestamp()-interval '2 hours',ends=clock_timestamp()-interval '1 second' where id=n;
 perform pg_temp.want(pg_temp.find('Lab timings') is null,'a notice comes down by itself');

 -- Bad input
 perform pg_temp.act(1);
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Bad link',1,2,'{"link":"javascript:alert(1)"}'))$q$,'Links must%');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Bad link',1,2,'{"link":"https://good.com@evil.com/"}'))$q$,'Links must%');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Backwards',2,1))$q$,'The end has to%');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Past',-2,-1))$q$,'The end is already%');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Long',1,999))$q$,'An event can last%');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','No seats',1,2,'{"capacity":0}'))$q$,'Places can be%');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Seats',1,2,'{"capacity":"many"}'))$q$,'Places can be%');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Nowhere',1,2,'{"place":"moon"}'))$q$,'Choose where%');
 -- Every place is built now, so take one away to check that an unbuilt place is refused.
 update game.venues set x=null,z=null where id='canteen';
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Stage',1,2,'{"place":"canteen"}'))$q$,'That place is not in the game yet%');
 update game.venues set x=-37,z=-206 where id='canteen';
 perform pg_temp.want((select bool_and(x is not null and z is not null) from game.venues where id='auditorium'),'the auditorium is a place in the game');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','csi','Dates',1,2,'{"starts":"soon"}'))$q$,'Choose the dates');
 perform pg_temp.fails($q$select public.game_post(null,pg_temp.post('event','nobody','Group',1,2))$q$,'You cannot post%');
 perform pg_temp.fails($q$select public.game_post(null,null)$q$,'Choose an event%');
 e:=public.game_post(null,pg_temp.post('event','college','Freshers day',2,5,'{"place":"auditorium","setting":"college","pinned":true}'));
 perform pg_temp.want((select state='published' and pinned from game.posts where id=e),'an admin without a character can publish and pin');

 -- Friends
 perform pg_temp.act(4);
 perform pg_temp.fails('select public.game_friend(pg_temp.id(4),''add'')','Player not found');
 perform public.game_friend(pg_temp.id(5),'add');
 perform pg_temp.want(public.game_person(pg_temp.id(5))->>'friend'='asked' and public.game_person(pg_temp.id(5))->>'place' is null,'a request alone shows nothing private');
 perform public.game_go(e,true);
 perform pg_temp.act(5);
 perform pg_temp.want((public.game_news()->>'requests')::int=1 and pg_temp.find('Freshers day')->'friends'='[]','the other player sees the request');
 perform public.game_friend(pg_temp.id(4),'add');
 update game.players set seen=clock_timestamp(),x=-37,z=-215 where id=pg_temp.id(4);
 v:=public.game_people();
 perform pg_temp.want(jsonb_array_length(v->'friends')=1 and v->'friends'->0->>'place'='Canteen' and v->'requests'='[]','friends see each other and where they are');
 perform pg_temp.want(pg_temp.find('Freshers day')->'friends'='["Checker C"]','and which events they go to');
 perform pg_temp.want(v::text not like '%example.test%','no emails');
 perform pg_temp.act(6);
 perform pg_temp.want(public.game_person(pg_temp.id(4))->>'place' is null,'a stranger does not see where someone is');
 perform pg_temp.act(4);
 perform public.game_friend(pg_temp.id(5),'block');
 perform pg_temp.want(jsonb_array_length(public.game_people()->'blocked')=1 and public.game_people('checker d')->'found'='[]','blocking hides the player');
 perform pg_temp.act(5);
 v:=public.game_person(pg_temp.id(4));
 perform pg_temp.want((v->>'hidden')::boolean and v->>'about'='' and v->>'place' is null and not (v->>'online')::boolean,'someone who blocked you shows only a name');
 perform public.game_report_person(pg_temp.id(4),'Blocked me after being rude');
 perform pg_temp.want((select count(*) from game.person_reports where player=pg_temp.id(4))=1,'but can be reported');
 delete from game.person_reports;
 perform public.game_friend(pg_temp.id(4),'block');
 perform pg_temp.want(public.game_news()->'blocked'=jsonb_build_array(pg_temp.id(4)),'and blocked back, which lists them for the chat filter');
 perform public.game_friend(pg_temp.id(4),'unblock');
 perform pg_temp.want(public.game_news()->'blocked'='[]','the game never says who blocked you');
 perform pg_temp.fails('select public.game_friend(pg_temp.id(4),''add'')','Player not found');
 perform pg_temp.want(public.game_people()->'friends'='[]' and public.game_people('checker')->>'found' not like '%Checker C%' and jsonb_array_length(public.game_people('checker c')->'found')=1,'and hides you from them unless they type your whole name');
 perform pg_temp.act(4);
 perform pg_temp.fails('select public.game_friend(pg_temp.id(5),''add'')','Unblock%');
 perform public.game_friend(pg_temp.id(5),'unblock');
 perform pg_temp.fails($q$select public.game_profile('Hi','robotics','','')$q$,'Choose a department%');
 perform public.game_profile('Hi','ece','2nd year','https://www.linkedin.com/in/x');
 perform pg_temp.act(5);
 perform pg_temp.want(public.game_person(pg_temp.id(4))->>'department' like 'Electronics%','profile saved');

 -- Reports
 perform pg_temp.fails('select public.game_report_person(pg_temp.id(4),'' '')','Say what happened');
 perform public.game_report_person(pg_temp.id(4),'Rude');
 perform public.game_report_person(pg_temp.id(4),'Very rude');
 perform pg_temp.fails('select public.game_admin_reports_done(pg_temp.id(4))','Admins only');
 perform pg_temp.act(1);
 perform pg_temp.want(jsonb_array_length(public.game_desk()->'reports')=1 and public.game_desk()->'reports'->0->'reports'->0->>'reason'='Very rude','admins see one report per person');
 perform public.game_admin_reports_done(pg_temp.id(4));
 perform pg_temp.want(public.game_desk()->'reports'='[]','and can close it');
 perform public.game_admin_player(pg_temp.id(7),'kick','Rude');
 perform pg_temp.act(2);
 e:=public.game_post(null,pg_temp.post('event','robotics','Draft',1,2));
 for i in 1..60 loop perform public.game_post(e,pg_temp.post('event','robotics','Draft '||i%3,1,2));end loop;
 perform pg_temp.act(1);
 perform pg_temp.want(public.game_admin()->'log'->0->>'action'='kick','a lead cannot bury admin history');
 perform pg_temp.want(jsonb_array_length(public.game_admin_post_log())<10 and public.game_admin_post_log()->0->>'target'='Draft 0','their edits are kept in their own list');
 perform public.game_admin_poster(pg_temp.id(2),'robotics',false);
 perform pg_temp.act(2);
 perform pg_temp.fails('select public.game_desk()','Ask an admin%');
 perform pg_temp.fails('select public.game_admin_post_log()','Admins only');
 perform pg_temp.act(3);
 update game.players set status='banned' where id=pg_temp.id(3);
 perform pg_temp.fails('select public.game_desk()','An admin removed you%');
end $test$;
rollback;
