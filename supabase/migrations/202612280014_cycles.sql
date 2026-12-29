-- Players' own cycles. Riding is free for everyone; a design and a reserved place in the stand come at level 2.
create table game.cycles(player uuid primary key references game.players on delete cascade,
 slot int unique check(slot between 0 and 49),design jsonb not null,made timestamptz not null default clock_timestamp());

-- A known style, plain colours and known extras, each open at the player's level. src/game/cycling.ts has the same levels.
create function game.cycle_design(design jsonb,level int) returns jsonb language plpgsql immutable set search_path='' as $$
declare need int; part text; picked text[]:='{}';
begin
 if design is null or jsonb_typeof(design)<>'object' then raise exception 'Choose a cycle';end if;
 need:=case design->>'style' when 'roadster' then 2 when 'city' then 2 when 'mountain' then 3 end;
 if need is null then raise exception 'Choose a cycle';end if;
 foreach part in array array['frame','trim','seat'] loop
 if (design->>part ~ '^#[0-9a-fA-F]{6}$') is not true then raise exception 'Choose a colour';end if;
 end loop;
 if jsonb_typeof(design->'extras')='array' then
 select coalesce(array_agg(e.id order by e.n),'{}'),greatest(need,max(e.level)) into picked,need
 from (values(1,'basket',2),(2,'bottle',2),(3,'flag',3),(4,'glow',4)) e(n,id,level) where design->'extras' ? e.id;
 end if;
 if cycle_design.level<need then raise exception 'That opens at level %',need;end if;
 return jsonb_build_object('style',design->>'style','frame',lower(design->>'frame'),'trim',lower(design->>'trim'),'seat',lower(design->>'seat'),'extras',to_jsonb(picked));
end $$;
create function game.cycle_list(viewer uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',c.player,'name',p.name,'slot',c.slot,'design',c.design,'mine',c.player=viewer) order by c.slot nulls last,c.made),'[]')
 from game.cycles c join game.players p on p.id=c.player where p.status<>'banned' $$;
create function public.game_cycles() returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 return game.cycle_list(p.id);
end $$;
create function public.game_save_cycle(design jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing(); d jsonb; place int;
begin
 if p.level<2 then raise exception 'You can design your own cycle from level 2';end if;
 d:=game.cycle_design(game_save_cycle.design,p.level);
 -- One at a time, so two players never get the same place.
 perform pg_advisory_xact_lock(hashtext('game.cycles'));
 select c.slot into place from game.cycles c where c.player=p.id;
 if place is null then
 select min(s) into place from generate_series(0,49) s where not exists(select 1 from game.cycles c where c.slot=s);
 if place is null then
 -- A full stand gives up the place of whoever has been away longest, after 30 days. They keep their cycle.
 select c.slot into place from game.cycles c join game.players o on o.id=c.player
 where c.slot is not null and o.seen<clock_timestamp()-interval '30 days' order by o.seen limit 1;
 update game.cycles c set slot=null where c.slot=place;
 end if;
 end if;
 insert into game.cycles as c(player,slot,design) values(p.id,place,d)
 on conflict(player) do update set slot=excluded.slot,design=excluded.design;
 return game.cycle_list(p.id);
end $$;

alter table game.cycles enable row level security;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in('game'::regnamespace,'public'::regnamespace)
 and (p.pronamespace='game'::regnamespace or p.proname ~ '^game_') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 if f::text !~ '^game\.' then execute format('grant execute on function %s to authenticated',f);end if;
 end loop;
end $$;
