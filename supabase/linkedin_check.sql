-- Checks for LinkedIn names. Everything is rolled back.
\set ON_ERROR_STOP on
begin;
create function pg_temp.act(who int) returns uuid language sql as $$
 select (set_config('request.jwt.claims',json_build_object('sub',('00000000-0000-4000-8000-00000000000'||who)::uuid,'role','authenticated')::text,true)::jsonb->>'sub')::uuid $$;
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
create function pg_temp.connect(who int,name text,account text default null) returns void language sql as $$
 insert into auth.identities(user_id,provider,provider_id,identity_data) values(pg_temp.act(who),'linkedin_oidc',coalesce(account,'li'||who),jsonb_build_object('name',name)) $$;
insert into auth.users(id,email,email_confirmed_at) select ('00000000-0000-4000-8000-00000000000'||n)::uuid,'check'||n||'@example.test',now() from generate_series(1,6) n;
do $$
declare v jsonb;
begin
 perform pg_temp.act(1);
 perform pg_temp.want(public.game_join('Rishi','{}')->'linkedin'='null','switched off, nothing changes');
 update game.players set xp=14450 where id=auth.uid();
 insert into game.admins values(auth.uid(),true);
 perform pg_temp.act(2);perform public.game_join('Bhavya','{}');
 update game.settings set linkedin='admins';
 perform pg_temp.want(public.game_me()->'linkedin'='null' and public.game_beat(0,-5)->>'name'='Bhavya','trying it out leaves other players alone');
 perform pg_temp.act(1);
 perform pg_temp.want(public.game_me()->>'linkedin'='needed','an admin is asked to connect');
 perform pg_temp.fails('select public.game_beat(0,-5)','Connect LinkedIn first');
 perform pg_temp.connect(1,'Asha  Rao, MBA (She/Her) 🚀');
 v:=public.game_me();
 perform pg_temp.want(v->>'name'='Asha Rao' and v->>'linkedin'='done' and (v->>'level')::int=18,'the profile name replaces the old one and progress stays');
 perform public.game_beat(0,-5);
 update game.settings set linkedin='everyone';
 perform pg_temp.act(2);perform pg_temp.fails('select public.game_beat(0,-5)','Connect LinkedIn first');
 perform pg_temp.act(3);
 perform pg_temp.fails($q$select public.game_join('Made Up','{}')$q$,'Connect LinkedIn first');
 perform pg_temp.connect(3,'Asha Rao');
 perform pg_temp.want(public.game_me()->>'suggested'='Asha Rao','a new player sees the LinkedIn name');
 perform pg_temp.want(public.game_join('Made Up','{}')->>'name'='Asha Rao 2','a typed name is ignored, and a shared name gets a number');
 update auth.identities set identity_data='{"name":"Someone Else"}' where provider='linkedin_oidc' and user_id=auth.uid();
 perform pg_temp.want(public.game_me()->>'name'='Asha Rao 2','changing LinkedIn later changes nothing');
 delete from auth.identities where user_id=auth.uid();perform pg_temp.connect(3,'Third Name','other');
 perform pg_temp.want(public.game_me()->>'name'='Asha Rao 2','connecting another LinkedIn changes nothing');
 perform pg_temp.connect(4,'Different Person','li1');
 perform pg_temp.fails('select public.game_me()','That LinkedIn account already belongs%');
 delete from auth.identities where user_id=auth.uid();
 -- Names LinkedIn allows
 for v in select to_jsonb(x) from (values('Asha Rao - Student','Asha Rao'),('Zoë Rao','Zoe Rao'),('José García','Jose Garcia'),('Asha (She/Her) Rao (MBA)','Asha Rao'),('Łukasz | Engineer','Lukasz'),('Dr. K. Sai Teja','Dr. K. Sai Teja'),('D’Souza','D''Souza'),('రవి తేజ',null),('A',null),('Principal',null)) x(given,want) loop
 perform pg_temp.want(game.plain_name(v->>'given') is not distinct from v->>'want',(v->>'given')||' becomes '||coalesce(v->>'want','nothing'));end loop;
 perform pg_temp.connect(5,'రవి తేజ');
 perform pg_temp.want(public.game_me()->>'linkedin'='unnamed','a name in another script does not lock anyone out');
 perform pg_temp.want(public.game_join('Ravi Teja','{}')->>'status'='pending','they type a name and an admin checks it');
 insert into auth.identities(user_id,provider,provider_id,identity_data) values(pg_temp.act(6),'google','g6','{"full_name":"Sita Devi"}');
 perform pg_temp.connect(6,'సీత');
 perform pg_temp.want(public.game_join('Typed Name','{}')->>'name'='Sita Devi','the Google name comes next');
 -- Players who have not connected yet
 perform pg_temp.act(2);
 perform pg_temp.want(public.game_me()->>'status'='pending' and public.game_me()->>'linkedin'='needed','the live rooms refuse someone who still has to connect');
 perform pg_temp.connect(2,'King');
 perform pg_temp.want(public.game_me()->>'name'='Bhavya' and public.game_me()->>'status'='active','an odd LinkedIn name leaves an existing player''s name alone');
 update game.players set status='banned' where id=auth.uid();
 delete from auth.users where id=auth.uid();
 insert into auth.users(id,email,email_confirmed_at) values('00000000-0000-4000-8000-000000000007','new7@example.test',now());
 perform pg_temp.connect(7,'New Name','li2');
 perform pg_temp.fails('select public.game_me()','An admin removed you%');
 delete from auth.users where id=pg_temp.act(3);
 perform pg_temp.want(not exists(select 1 from game.linked where account='li3'),'erasing an account removes its LinkedIn record');
end $$;
rollback;
