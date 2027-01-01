-- The parkour course on the ground. Reaching the top on a laptop is worth 10 rupees, once per player, paid by hand.
-- The server cannot see the jumps, so it bounds what a claim is worth: checkpoints in order, a shortest time for
-- each leg, and the path walked since the last checkpoint, which must start and end on the right pads, never touch
-- the ground and never move faster than a person can. Someone who reads the code can still forge all of that,
-- so an admin looks at each finisher before paying. The pads are those of src/game/parkour.ts.
create table game.checkpoints(n int primary key,x numeric not null,z numeric not null,half numeric not null,y numeric not null,
 seconds numeric not null); -- shortest time for the leg that ends here
insert into game.checkpoints values
(0,-114,-52,1.5,-1.62,0),(1,-114,-65,1.3,-0.12,2.5),(2,-121,-75.5,1.75,1.18,3),(3,-116.8,-91,1.75,6.58,18);
create table game.climbs(player uuid primary key references game.players on delete cascade,
 next int not null default 1,at timestamptz not null default clock_timestamp(),legs jsonb not null default '[]');
create table game.finishes(player uuid primary key references game.players on delete cascade,
 finished timestamptz not null default clock_timestamp(),seconds numeric not null,legs jsonb not null,
 laptop boolean not null,tries int not null default 1,paid timestamptz,paid_by uuid);
alter table game.checkpoints enable row level security;
alter table game.climbs enable row level security;
alter table game.finishes enable row level security;

create function game.climb_view(who uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('next',coalesce((select c.next from game.climbs c where c.player=who),0),
 'done',(select jsonb_build_object('seconds',f.seconds,'paid',f.paid is not null,'laptop',f.laptop,
 'place',(select count(*) from game.finishes o where o.laptop=f.laptop and o.finished<=f.finished))
 from game.finishes f where f.player=who)) $$;
create function public.game_climb() returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 return game.climb_view(p.id);
end $$;
create function public.game_climb_start() returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 perform game.arrived(p);
 if not game.inside('ground',p.x,p.z) then raise exception 'Go to the parkour course on the ground';end if;
 insert into game.climbs(player) values(p.id) on conflict do nothing;
 return game.climb_view(p.id);
end $$;
create function public.game_climb_point(point int,path jsonb,touch boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing(); c game.climbs; a game.checkpoints; b game.checkpoints; f game.finishes;
 took numeric; n int; far numeric; laptop boolean; done jsonb; agent text;
begin
 perform game.arrived(p);
 if not game.inside('ground',p.x,p.z) then raise exception 'Go to the parkour course on the ground';end if;
 select * into c from game.climbs u where u.player=p.id for update;
 if c.player is null then raise exception 'Start from the first pad';end if;
 agent:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'user-agent','');
 laptop:=touch is false and agent !~* '(mobi|android|iphone|ipad)';
 select * into f from game.finishes u where u.player=p.id;
 -- A phone finisher may climb the last leg again on a laptop.
 if not(point between 1 and 3 and (point=c.next or (point=3 and f.player is not null and not f.laptop and laptop))) is true then
 raise exception 'Reach the checkpoints in order';end if;
 select * into a from game.checkpoints where game.checkpoints.n=point-1;
 select * into b from game.checkpoints where game.checkpoints.n=point;
 took:=extract(epoch from clock_timestamp()-c.at);
 if took<b.seconds then raise exception 'That was too fast to count';end if;
 if jsonb_typeof(path) is distinct from 'array' then raise exception 'That climb did not count';end if;
 n:=jsonb_array_length(path);
 if n not between 3 and 1500 or n*0.2>took+3 then raise exception 'That climb did not count. Start again from your checkpoint';end if;
 if exists(select 1 from jsonb_array_elements(path) q where (jsonb_typeof(q)='array' and jsonb_typeof(q->0)='number'
 and jsonb_typeof(q->1)='number' and jsonb_typeof(q->2)='number') is not true) then raise exception 'That climb did not count';end if;
 with s as (select o,(q->>0)::numeric x,(q->>1)::numeric y,(q->>2)::numeric z from jsonb_array_elements(path) with ordinality e(q,o)),
 d as (select *,x-lag(x) over w dx,y-lag(y) over w dy,z-lag(z) over w dz from s window w as (order by o))
 select sum(sqrt(dx*dx+dz*dz)) into far from d
 having bool_and(x between -134 and -108 and z between -118 and -48 and y between -1.8 and 8.5)
 and coalesce(max(sqrt(dx*dx+dy*dy+dz*dz)),0)<=3
 and bool_and(o<>1 or (abs(x-a.x)<=a.half+0.25 and abs(z-a.z)<=a.half+0.25 and abs(y-a.y)<0.1))
 and bool_and(o<>n or (abs(x-b.x)<=b.half+0.25 and abs(z-b.z)<=b.half+0.25 and abs(y-b.y)<0.1));
 if far is null or far<sqrt((a.x-b.x)^2+(a.z-b.z)^2)-4 then raise exception 'That climb did not count. Start again from your checkpoint';end if;
 -- Only the latest leg to each checkpoint is kept.
 done:=(select coalesce(jsonb_agg(l order by (l->>'point')::int),'[]') from jsonb_array_elements(c.legs) l where (l->>'point')::int<point)
 ||jsonb_build_object('point',point,'seconds',round(took,1),'laptop',laptop);
 update game.climbs u set next=greatest(u.next,point+1),at=clock_timestamp(),legs=done where u.player=p.id;
 if point=3 then
 insert into game.finishes as g(player,seconds,legs,laptop)
 values(p.id,(select sum((l->>'seconds')::numeric) from jsonb_array_elements(done) l),done,laptop)
 on conflict(player) do update set finished=clock_timestamp(),seconds=excluded.seconds,legs=excluded.legs,laptop=true,tries=g.tries+1
 where not g.laptop and excluded.laptop;
 end if;
 return game.climb_view(p.id);
end $$;

create function public.game_admin_climbs() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=game.admin();
begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'email',u.email,'place',f.place,
 'finished',floor(extract(epoch from f.finished)*1000),'seconds',f.seconds,'tries',f.tries,'laptop',f.laptop,
 -- The hard leg takes a good player most of a minute.
 'quick',coalesce((f.legs->-1->>'seconds')::numeric<30,false),
 'paid',floor(extract(epoch from f.paid)*1000)) order by f.laptop desc,f.finished)
 from (select *,row_number() over(partition by laptop order by finished) place from game.finishes) f
 join game.players p on p.id=f.player join auth.users u on u.id=p.id),'[]');
end $$;
create function public.game_admin_climb_paid(player uuid,paid boolean) returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=game.admin(); label text;
begin
 if paid is null then raise exception 'Choose yes or no';end if;
 select p.name into label from game.players p where p.id=game_admin_climb_paid.player;
 update game.finishes f set paid=case when game_admin_climb_paid.paid then clock_timestamp() end,paid_by=case when game_admin_climb_paid.paid then who end
 where f.player=game_admin_climb_paid.player and f.laptop and (f.paid is not null) is distinct from game_admin_climb_paid.paid;
 if found then insert into game.admin_log(admin,action,target) values(who,case when paid then 'paid parkour prize' else 'unmark parkour prize' end,label);end if;
end $$;

do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in('game'::regnamespace,'public'::regnamespace)
 and p.proname ~ '^(game_)?(admin_)?climb' loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 if f::text !~ '^game\.' then execute format('grant execute on function %s to authenticated',f);end if;
 end loop;
end $$;
