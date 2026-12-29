-- Checks socials on profiles and who may see them. Everything is rolled back.
-- psql "$DATABASE_URL" -f supabase/socials_check.sql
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
insert into auth.users(id,email,email_confirmed_at) select pg_temp.id(n),'check'||n||'@example.test',now() from generate_series(1,3) n;
do $test$
declare v jsonb; name text;
begin
 foreach name in array array['Checker A','Checker B','Checker C'] loop
 perform pg_temp.act(ascii(right(name,1))-64);perform public.game_join(name,'{"model":"dev"}');end loop;
 perform pg_temp.act(1);
 perform public.game_profile('Hi','ece','2nd year','https://site.example','{"instagram":"a.checker_1","github":"a-checker","x":"a_checker"}');
 perform pg_temp.act(2);
 v:=public.game_person(pg_temp.id(1));
 perform pg_temp.want(v->>'instagram'='a.checker_1' and v->>'github'='a-checker' and v->>'x'='a_checker' and v->>'link'='https://site.example','players see each other''s socials');
 perform pg_temp.want(v::text not like '%example.test%' and public.game_people('checker')::text not like '%example.test%','and never the sign-in email');
 perform pg_temp.want(v ? 'linkedin','a profile has room for LinkedIn');
 perform public.game_profile('','','','','{"instagram":""}');
 perform pg_temp.want(public.game_people()->'me'->>'instagram'='','socials are optional');

 perform pg_temp.act(1);
 perform public.game_profile('Hi','ece','2nd year','https://site.example','{"linkedin":"a-checker-12"}');
 perform pg_temp.act(2);
 perform pg_temp.want(public.game_person(pg_temp.id(1))->>'linkedin'='a-checker-12','LinkedIn is saved as a username too');

 -- Friends only
 perform pg_temp.act(3);
 perform public.game_profile('','','','','{"private":true}');
 perform pg_temp.want((public.game_people()->'me'->'private')='true','the choice is remembered before any links are added');
 perform pg_temp.act(2);
 perform pg_temp.want((public.game_person(pg_temp.id(3))->'private')='false','and others are not told about links that are not there');
 perform pg_temp.act(1);
 perform public.game_profile('Hi','ece','2nd year','https://site.example','{"instagram":"a.checker_1","private":true}');
 perform pg_temp.want(public.game_people()->'me'->>'instagram'='a.checker_1','the player still sees their own');
 perform public.game_profile('Hello','ece','2nd year','https://site.example');
 perform pg_temp.want((select instagram='a.checker_1' and private and about='Hello' from game.profiles where player=pg_temp.id(1)),'a page opened before the change leaves socials alone');
 perform pg_temp.act(2);
 v:=public.game_person(pg_temp.id(1));
 perform pg_temp.want(v->>'instagram'='' and v->>'link'='' and v->'private'='true' and v->>'about'='Hello','strangers only learn that friends see more');
 perform pg_temp.want(public.game_people('checker a')::text not like '%a.checker_1%','also in search');
 perform public.game_friend(pg_temp.id(1),'add');
 perform pg_temp.want(public.game_person(pg_temp.id(1))->>'instagram'='','a request is not enough');
 perform pg_temp.act(1);perform public.game_friend(pg_temp.id(2),'add');
 perform pg_temp.act(2);
 perform pg_temp.want(public.game_person(pg_temp.id(1))->>'instagram'='a.checker_1','friends see them');
 update game.players p set seen=clock_timestamp(),x=(l.x1+l.x2)/2,z=(l.z1+l.z2)/2 from game.places l where l.id='library' and p.id=pg_temp.id(1);
 perform pg_temp.want(public.game_person(pg_temp.id(1))->>'place'='Library','the library wins over the auditorium above it');
 perform pg_temp.act(1);perform public.game_friend(pg_temp.id(2),'block');
 perform pg_temp.act(2);
 perform pg_temp.want(public.game_person(pg_temp.id(1))::text not like '%a.checker_1%','blocked players do not');

 -- Only plain usernames
 foreach name in array array['https://evil.example','a/b','a?b','a b','..','.a','a.','a..b','<b>',repeat('a',31)] loop
 perform pg_temp.fails(format('select public.game_profile('''','''','''','''',%L)',jsonb_build_object('instagram',name)),'That is not an Instagram%');end loop;
 perform pg_temp.fails($q$select public.game_profile('','','','','{"linkedin":"a/b"}')$q$,'That is not a LinkedIn%');
 perform pg_temp.fails($q$select public.game_profile('','','','','{"github":"-a"}')$q$,'That is not a GitHub%');
 perform pg_temp.fails($q$select public.game_profile('','','','','{"x":"a.b"}')$q$,'That is not an X%');
 perform pg_temp.want(true,'only plain usernames are saved');
 perform pg_temp.want(not has_function_privilege('anon','public.game_profile(text,text,text,text,jsonb)','EXECUTE') and has_function_privilege('authenticated','public.game_profile(text,text,text,text,jsonb)','EXECUTE')
 and (select count(*)=1 from pg_proc where proname='game_profile'),'functions stay closed');
end $test$;
rollback;
