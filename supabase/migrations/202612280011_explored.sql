-- The campus map each player has opened, their saved spot, and the secrets they found.
-- None of this pays anything, so a forged map gives no points, tokens or level.

-- One bit for each 6 metre square of src/game/explore.ts, 44 across and 48 down.
create table game.explored(player uuid primary key references game.players on delete cascade,
 cells bit(2112) not null,changed timestamptz not null default clock_timestamp());
-- Hidden things around campus. A later one is one more row here and one line in src/game/explore.ts.
create table game.secrets(id text primary key,x numeric not null,z numeric not null);
insert into game.secrets values('pump-room',26.4,-133.6);
create table game.finds(player uuid not null references game.players on delete cascade,secret text not null references game.secrets on update cascade,
 found timestamptz not null default clock_timestamp(),primary key(player,secret));

create function game.found(who uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(f.secret order by f.found),'[]') from game.finds f where f.player=who $$;
create function public.game_explored() returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 return jsonb_build_object('cells',(select e.cells::text from game.explored e where e.player=p.id),'x',p.x,'z',p.z,'finds',game.found(p.id));
end $$;
-- Adds squares. Nothing here can close one again.
create function public.game_explore(cells text) returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing(); now_open text;
begin
 if (length(game_explore.cells)=2112 and game_explore.cells ~ '^[01]+$') is not true then raise exception 'Invalid map';end if;
 insert into game.explored as e(player,cells) values(p.id,game_explore.cells::bit(2112))
 on conflict(player) do update set cells=e.cells|excluded.cells,changed=clock_timestamp() returning e.cells::text into now_open;
 return to_jsonb(now_open);
end $$;
create function public.game_find(secret text) returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 perform game.arrived(p);
 -- The same answer for a wrong name and a wrong spot, so guessing tells nobody anything.
 if not exists(select 1 from game.secrets s where s.id=game_find.secret and sqrt((s.x-p.x)^2+(s.z-p.z)^2)<=4) then raise exception 'There is nothing here';end if;
 insert into game.finds(player,secret) values(p.id,game_find.secret) on conflict do nothing;
 return game.found(p.id);
end $$;

alter table game.explored enable row level security;
alter table game.secrets enable row level security;
alter table game.finds enable row level security;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in('game'::regnamespace,'public'::regnamespace)
 and (p.pronamespace='game'::regnamespace or p.proname ~ '^game_') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 if f::text !~ '^game\.' then execute format('grant execute on function %s to authenticated',f);end if;
 end loop;
end $$;
