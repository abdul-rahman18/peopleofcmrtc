-- More ways to look, and three changes for each player after creating the character.
alter table game.players add looks_changed int not null default 0 check(looks_changed between 0 and 3);
-- A known character, plain colours and known extras. Anything else, 'none' included, is left out.
create or replace function game.looks(looks jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('model',case when looks->>'model' in('arjun','ananya','dev','meera','kabir','sana','rahul','priya') then looks->>'model' else 'arjun' end,
 'top',case when looks->>'top' ~ '^#[0-9a-fA-F]{6}$' then lower(looks->>'top') end,
 'bottom',case when looks->>'bottom' ~ '^#[0-9a-fA-F]{6}$' then lower(looks->>'bottom') end,
 'shoes',case when looks->>'shoes' ~ '^#[0-9a-fA-F]{6}$' then lower(looks->>'shoes') end,
 'hair',case when looks->>'hair' ~ '^#[0-9a-fA-F]{6}$' then lower(looks->>'hair') end,
 'skin',case when looks->>'skin' ~ '^#[0-9a-fA-F]{6}$' then lower(looks->>'skin') end,
 'accent',case when looks->>'accent' ~ '^#[0-9a-fA-F]{6}$' then lower(looks->>'accent') end,
 'glasses',case when looks->>'glasses' in('round','square','sun') then looks->>'glasses' end,
 'cap',case when looks->>'cap' in('cap','beanie') then looks->>'cap' end,
 'bag',case when looks->>'bag' in('backpack','sling') then looks->>'bag' end,
 'pattern',case when looks->>'pattern' in('stripes','checks') then looks->>'pattern' end,
 'card',case when looks->>'card' in('card') then looks->>'card' end)) $$;
-- Saving the same look again costs nothing.
create function game.change_look(p game.players,looks jsonb) returns void language plpgsql set search_path='' as $$
begin
 if game.looks(change_look.looks)=p.character then return;end if;
 if p.looks_changed>=3 then raise exception 'You have used all three character changes';end if;
 update game.players u set character=game.looks(change_look.looks),looks_changed=u.looks_changed+1 where u.id=p.id;
end $$;
create or replace function game.view(who uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',who,'name',p.name,'character',p.character,'changesLeft',3-coalesce(p.looks_changed,0),'level',coalesce(p.level,1),'xp',coalesce(p.xp,0),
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
 perform game.change_look(p,game_join.looks);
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
create or replace function public.game_look(looks jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 perform game.change_look(p,game_look.looks);
 return game.view(p.id);
end $$;

do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in('game'::regnamespace,'public'::regnamespace)
 and (p.pronamespace='game'::regnamespace or p.proname ~ '^game_') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 if f::text !~ '^game\.' then execute format('grant execute on function %s to authenticated',f);end if;
 end loop;
end $$;
