-- The CodeOHolics members room: 40 seats behind Block B's courtyard. Each approved member puts their own name on one, for good.
create table game.members(player uuid primary key references game.players on delete cascade,added timestamptz not null default clock_timestamp());
create table game.seats(seat int primary key check(seat between 0 and 39),player uuid not null unique references game.players on delete cascade,
 taken timestamptz not null default clock_timestamp());

create function game.seat_list(viewer uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('member',exists(select 1 from game.members m where m.player=viewer),
 'seats',coalesce((select jsonb_agg(jsonb_build_object('seat',s.seat,'name',case when p.status='banned' then 'Taken' else p.name end,'mine',s.player=viewer) order by s.seat)
 from game.seats s join game.players p on p.id=s.player),'[]')) $$;
create function public.game_seats() returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 return game.seat_list(p.id);
end $$;
-- The name is always the player's own, so nobody can write someone else's.
create function public.game_take_seat(seat int) returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 if (game_take_seat.seat between 0 and 39) is not true then raise exception 'Choose a seat';end if;
 -- Waits for an admin who is changing this member right now.
 perform 1 from game.members m where m.player=p.id for share;
 if not found then raise exception 'Only approved members can write on a seat';end if;
 if exists(select 1 from game.seats s where s.player=p.id) then raise exception 'Your name is already on a seat. It stays for good.';end if;
 insert into game.seats(seat,player) values(game_take_seat.seat,p.id) on conflict do nothing;
 if not found then raise exception 'Someone has just taken that seat. Choose another.';end if;
 return game.seat_list(p.id);
end $$;

-- Everyone who is a member or has a name on a seat.
create function public.game_admin_members() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=game.admin();
begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'email',u.email,'member',m.player is not null,'seat',s.seat) order by lower(p.name))
 from game.players p join auth.users u on u.id=p.id left join game.members m on m.player=p.id left join game.seats s on s.player=p.id
 where m.player is not null or s.player is not null),'[]');
end $$;
-- Ending a membership leaves a name that is already on a seat.
create function public.game_admin_member(player uuid,allow boolean) returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=game.admin(); label text;
begin
 if allow is null then raise exception 'Choose yes or no';end if;
 select p.name into label from game.players p where p.id=game_admin_member.player;
 if label is null then raise exception 'That player is gone';end if;
 if allow then insert into game.members(player) values(game_admin_member.player) on conflict do nothing;
 else delete from game.members m where m.player=game_admin_member.player;end if;
 if found then insert into game.admin_log(admin,action,target) values(who,case when allow then 'approve member' else 'end membership' end,label);end if;
end $$;
-- Takes a name off its seat, which frees the seat. The player is checked too, so a list that is out of date can't remove someone else.
create function public.game_admin_clear_seat(seat int,player uuid) returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=game.admin(); label text;
begin
 select p.name into label from game.players p where p.id=game_admin_clear_seat.player;
 delete from game.seats s where s.seat=game_admin_clear_seat.seat and s.player=game_admin_clear_seat.player;
 if not found then raise exception 'That name is no longer on the seat';end if;
 insert into game.admin_log(admin,action,target) values(who,'clear seat '||(game_admin_clear_seat.seat+1),label);
end $$;

-- Erasing a player also takes their name out of the history of this room. Otherwise as in 0007.
create or replace function public.game_admin_erase(player uuid,name text) returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=game.admin(true); old text; standing text; old_names text[];
 about text[]:=array['allow','kick','ban','make admin','remove admin','rename','let post','stop posting','close reports','take off event','let back on event','approve member','end membership'];
begin
 select p.name,p.status into old,standing from game.players p where p.id=game_admin_erase.player for update;
 if old is null then raise exception 'Player not found';end if;
 if game_admin_erase.name is distinct from old then raise exception 'Type the name exactly to erase this player';end if;
 if exists(select 1 from game.admins a where a.id=game_admin_erase.player) then raise exception 'Remove their admin role first';end if;
 if standing='banned' then insert into game.barred values(game.email_key(game_admin_erase.player)) on conflict do nothing;end if;
 -- Only rows about this player: other rows can hold the same word, like "ban Anil Kumar" or an event called "Dance".
 old_names:=array(select n.name from game.names n where n.player=game_admin_erase.player);
 update game.admin_log l set target='a former player',reason='' where l.target=any(old_names) and (l.action=any(about) or l.action like 'clear seat %');
 delete from game.post_log l where l.target=any(old_names) and l.action=any(about);
 delete from auth.users u where u.id=game_admin_erase.player;
 insert into game.admin_log(admin,action,target) values(who,'erase','a former player');
end $$;

alter table game.members enable row level security;
alter table game.seats enable row level security;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in('game'::regnamespace,'public'::regnamespace)
 and (p.pronamespace='game'::regnamespace or p.proname ~ '^game_') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 if f::text !~ '^game\.' then execute format('grant execute on function %s to authenticated',f);end if;
 end loop;
end $$;
