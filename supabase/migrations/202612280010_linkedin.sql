-- LinkedIn names. A player connects LinkedIn once, and the name on that profile is their name in the game for good.
-- Off until it is switched on:  update game.settings set linkedin='admins';  to try it, then 'everyone'.
alter table game.settings add linkedin text not null default 'off' check(linkedin in('off','admins','everyone'));
create table game.linked(player uuid primary key references auth.users on delete cascade,account text not null unique,
 name text, -- null when LinkedIn shows no name the game can use
 at timestamptz not null default clock_timestamp());
create function game.linkedin_needed(who uuid) returns boolean language sql stable set search_path='' as $$
 select case s.linkedin when 'everyone' then true when 'admins' then exists(select 1 from game.admins a where a.id=who) else false end
 and not exists(select 1 from game.linked l where l.player=who) from game.settings s $$;
-- Two people can share a name, so the second one gets a number.
create function game.free_name(label text,who uuid) returns text language sql stable set search_path='' as $$
 select t.name from (select n,label||case when n=1 then '' else ' '||n end as name from generate_series(1,1000) n) t
 where not exists(select 1 from game.players p where p.id<>who and game.name_key(p.name)=game.name_key(t.name)) order by t.n limit 1 $$;
-- Turns the name on a profile into one the game can show, or null. "José García, MBA (He/Him)" is Jose Garcia.
create function game.plain_name(name text) returns text language plpgsql immutable set search_path='' as $$
declare label text:=regexp_replace(normalize(translate(coalesce(plain_name.name,''),'øØđĐłŁı’‘','oOdDlLi'''''),NFD),'[\u0300-\u036f]','','g');
begin
 label:=regexp_replace(label,'\([^)]*\)|\[[^]]*\]',' ','g');
 label:=regexp_replace(label,'([,|•·@/]| [-–—] ).*$','');
 label:=btrim(regexp_replace(regexp_replace(label,'[^A-Za-z .''-]+',' ','g'),'\s+',' ','g'),' .-''');
 return game.real_name(label);
exception when raise_exception then return null;
end $$;
-- Keeps the name from the first LinkedIn account a player connects. Later changes there change nothing here.
create function game.link(who uuid) returns void language plpgsql set search_path='' as $$
declare i record; label text;
begin
 if game.linkedin_needed(who) is not true then return;end if;
 select d.provider_id,d.identity_data as data into i from auth.identities d where d.user_id=who and d.provider='linkedin_oidc' order by d.created_at limit 1;
 if i.provider_id is null then return;end if;
 if exists(select 1 from game.barred b where b.email='linkedin:'||i.provider_id) then raise exception 'An admin removed you from the game';end if;
 -- Someone whose LinkedIn name is in another script gets the name on their Google account.
 label:=coalesce(game.plain_name(nullif(concat_ws(' ',regexp_replace(i.data->>'given_name',',.*$',''),i.data->>'family_name'),'')),
 game.plain_name(coalesce(i.data->>'name',i.data->>'full_name')),game.plain_name(game.google_name(who)));
 insert into game.linked(player,account,name) values(who,i.provider_id,label) on conflict(player) do nothing;
 -- A player who already has a name keeps it if the new one would need an admin's check.
 if label is not null and not game.doubtful(label) then update game.players p set name=game.free_name(label,who) where p.id=who;end if;
exception when unique_violation then raise exception 'That LinkedIn account already belongs to another player';
end $$;
-- Someone erased while banned can't come back with the same LinkedIn.
create function game.bar_linkedin() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='banned' then insert into game.barred select 'linkedin:'||l.account from game.linked l where l.player=old.id on conflict do nothing;end if;
 return old;
end $$;
create trigger bar_linkedin before delete on game.players for each row execute function game.bar_linkedin();
create or replace function game.view(who uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',who,'name',p.name,'character',p.character,'level',coalesce(p.level,1),'xp',coalesce(p.xp,0),
 'points',coalesce(p.points,0),'tokens',coalesce(p.tokens,0),'energy',round(coalesce(p.energy,100),1),'tired',coalesce(p.tired,false),
 'stats',jsonb_build_object('strength',round(coalesce(p.strength,0),1),'stamina',round(coalesce(p.stamina,0),1),'agility',round(coalesce(p.agility,0),1)),
 'choresToday',coalesce((select jsonb_object_agg(ref,times) from game.ledger where player=who and day=game.today() and kind='chore'),'{}'),
 'chores',game.chore_list(who),
 -- The live rooms let in only 'active' players, so this keeps out anyone who still has to connect.
 'status',case when p.id is not null and p.status='active' and game.linkedin_needed(who) then 'pending' when p.status='kicked' and p.kicked_until<=clock_timestamp() then 'active' else coalesce(p.status,'active') end,
 'reason',case when p.id is not null and p.status='active' and game.linkedin_needed(who) then 'Connect LinkedIn to keep playing.' else coalesce(p.reason,'') end,'admin',exists(select 1 from game.admins a where a.id=who),
 -- The Google account's name, offered once to someone who has not joined yet.
 'suggested',case when p.id is null then coalesce((select l.name from game.linked l where l.player=who),game.google_name(who)) end,
 'linkedin',case when game.linkedin_needed(who) then 'needed' else (select case when l.name is null then 'unnamed' else 'done' end from game.linked l where l.player=who) end,
 'serverTime',floor(extract(epoch from clock_timestamp())*1000))
 from (select who) w left join game.players p on p.id=w.who $$;
create or replace function game.playing() returns game.players language plpgsql set search_path='' as $$
declare p game.players;
begin
 select * into p from game.players where id=game.caller() for update;
 if p.id is null then raise exception 'Choose a character first';end if;
 if game.linkedin_needed(p.id) then raise exception 'Connect LinkedIn first';end if;
 if p.status='kicked' and p.kicked_until<=clock_timestamp() then
 update game.players set status='active',reason='',kicked_until=null where id=p.id returning * into p;end if;
 if p.status<>'active' then
 raise exception '%',case p.status when 'pending' then 'An admin has to approve you first' else 'An admin removed you from the game' end;end if;
 perform game.deal(p.id);
 return p;
end $$;
create or replace function public.game_me() returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare who uuid:=game.caller();
begin
 perform game.link(who);
 perform game.deal(who);
 return game.view(who);
end $$;
create or replace function public.game_join(name text,looks jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=game.caller(); p game.players; label text; doubt boolean;
begin
 perform game.link(who);
 if game.linkedin_needed(who) then raise exception 'Connect LinkedIn first';end if;
 -- Only a known character is ever saved, because every other player's game loads it.
 looks:=game.looks(game_join.looks);
 if exists(select 1 from game.players q where q.id=who) then
 p:=game.playing();
 if regexp_replace(btrim(game_join.name),'\s+',' ','g') is distinct from p.name and game_join.name is distinct from p.name then raise exception 'Your name stays the same after you join. An admin can correct it.';end if;
 update game.players q set character=game_join.looks where q.id=who;
 else
 if exists(select 1 from game.barred b where b.email=game.email_key(who)) then raise exception 'An admin removed you from the game';end if;
 label:=(select game.free_name(l.name,who) from game.linked l where l.player=who);
 if label is null then label:=game.real_name(game_join.name);end if;
 -- Nobody types their own name unless LinkedIn has none the game can show, and then an admin checks it.
 doubt:=game.doubtful(label) or exists(select 1 from game.linked l where l.player=who and l.name is null);
 insert into game.players(id,name,character,status,reason) select who,label,game_join.looks,case when approval or doubt then 'pending' else 'active' end,
 case when doubt then 'An admin is checking your name. This page opens by itself once they let you in.' else '' end from game.settings;
 end if;
 perform game.deal(who);
 return game.view(who);
exception when unique_violation then raise exception 'Someone already has that name. Add your surname or initial.';
end $$;

alter table game.linked enable row level security;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in('game'::regnamespace,'public'::regnamespace)
 and (p.pronamespace='game'::regnamespace or p.proname ~ '^game_') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 if f::text !~ '^game\.' then execute format('grant execute on function %s to authenticated',f);end if;
 end loop;
end $$;
