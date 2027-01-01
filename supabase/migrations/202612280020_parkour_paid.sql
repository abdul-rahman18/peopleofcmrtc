-- Remembers who has been paid, by a hash of the email, so erasing a player and joining again cannot pay twice.
create table game.prizes(email text primary key,at timestamptz not null default clock_timestamp());
alter table game.prizes enable row level security;
create or replace function public.game_admin_climbs() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare who uuid:=game.admin();
begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'email',u.email,'place',f.place,
 'finished',floor(extract(epoch from f.finished)*1000),'seconds',f.seconds,'tries',f.tries,'laptop',f.laptop,
 -- The hard leg takes a good player most of a minute.
 'quick',coalesce((f.legs->-1->>'seconds')::numeric<30,false),
 'paid',floor(extract(epoch from f.paid)*1000),
 -- Paid before on an account with this email that has since been erased.
 'paidBefore',f.paid is null and exists(select 1 from game.prizes z where z.email=game.email_key(p.id))) order by f.laptop desc,f.finished)
 from (select *,row_number() over(partition by laptop order by finished) place from game.finishes) f
 join game.players p on p.id=f.player join auth.users u on u.id=p.id),'[]');
end $$;
create or replace function public.game_admin_climb_paid(player uuid,paid boolean) returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=game.admin(); label text;
begin
 if paid is null then raise exception 'Choose yes or no';end if;
 select p.name into label from game.players p where p.id=game_admin_climb_paid.player;
 if paid and exists(select 1 from game.prizes z where z.email=game.email_key(game_admin_climb_paid.player))
 and exists(select 1 from game.finishes f where f.player=game_admin_climb_paid.player and f.paid is null) then
 raise exception 'This email has already been paid once';end if;
 update game.finishes f set paid=case when game_admin_climb_paid.paid then clock_timestamp() end,paid_by=case when game_admin_climb_paid.paid then who end
 where f.player=game_admin_climb_paid.player and f.laptop and (f.paid is not null) is distinct from game_admin_climb_paid.paid;
 if found then
 if paid then insert into game.prizes(email) values(game.email_key(game_admin_climb_paid.player)) on conflict do nothing;
 else delete from game.prizes z where z.email=game.email_key(game_admin_climb_paid.player);end if;
 insert into game.admin_log(admin,action,target) values(who,case when paid then 'paid parkour prize' else 'unmark parkour prize' end,label);
 end if;
end $$;

