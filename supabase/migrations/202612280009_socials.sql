-- Optional socials on player profiles, on top of 202612280006_clubs.sql.
-- Only usernames are saved. The game builds the addresses, so an "Instagram" button can't open some other site.
alter table game.profiles add column linkedin text not null default '' check(linkedin ~ '^([A-Za-z0-9%-]{3,100})?$'),
 add column instagram text not null default '' check(instagram ~ '^([A-Za-z0-9_](\.?[A-Za-z0-9_]){0,29})?$' and length(instagram)<=30),
 add column github text not null default '' check(github ~ '^([A-Za-z0-9](-?[A-Za-z0-9]){0,38})?$' and length(github)<=39),
 add column x text not null default '' check(x ~ '^[A-Za-z0-9_]{0,15}$'),
 -- The website and the socials above are shown to friends only.
 add column private boolean not null default false;
-- Profiles had one link for everything. Links to these sites move to their own place.
update game.profiles set linkedin=substring(link from '^https://(?:[a-z]+\.)?linkedin\.com/in/([A-Za-z0-9%-]{3,100})/?(?:\?.*)?$'),link='' where link ~ '^https://([a-z]+\.)?linkedin\.com/in/[A-Za-z0-9%-]{3,100}/?(\?.*)?$';
update game.profiles set instagram=substring(link from '^https://(?:www\.)?instagram\.com/([A-Za-z0-9_](?:\.?[A-Za-z0-9_]){0,29})/?(?:\?.*)?$'),link='' where link ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9_](\.?[A-Za-z0-9_]){0,29}/?(\?.*)?$' and length(substring(link from 'com/([A-Za-z0-9_.]+)'))<=30;
update game.profiles set github=substring(link from '^https://(?:www\.)?github\.com/([A-Za-z0-9](?:-?[A-Za-z0-9]){0,38})/?(?:\?.*)?$'),link='' where link ~ '^https://(www\.)?github\.com/[A-Za-z0-9](-?[A-Za-z0-9]){0,38}/?(\?.*)?$' and length(substring(link from 'com/([A-Za-z0-9-]+)'))<=39;
update game.profiles set x=substring(link from '^https://(?:www\.)?(?:x|twitter)\.com/([A-Za-z0-9_]{1,15})/?(?:\?.*)?$'),link='' where link ~ '^https://(www\.)?(x|twitter)\.com/[A-Za-z0-9_]{1,15}/?(\?.*)?$';

create or replace function game.person(who uuid,other uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.id,'name',p.name,'character',p.character,'level',p.level,'about',coalesce(f.about,''),
 'department',d.name,'year',coalesce(f.year,''),'linkedin',case when s.open then coalesce(f.linkedin,'') else '' end,
 'link',case when s.open then coalesce(f.link,'') else '' end,
 'instagram',case when s.open then coalesce(f.instagram,'') else '' end,'github',case when s.open then coalesce(f.github,'') else '' end,'x',case when s.open then coalesce(f.x,'') else '' end,
 -- The player sees their own choice. To anyone else this only says that friends see more.
 'private',coalesce(f.private and (who=p.id or (f.link,f.linkedin,f.instagram,f.github,f.x)<>('','','','','')),false),
 'online',coalesce(p.seen>clock_timestamp()-interval '45 seconds',false),
 'posts',coalesce((select jsonb_agg(g.name order by g.name) from game.groups g where g.id in(select game.posts_for(p.id))),'[]'),
 'friend',case when game.friends(who,p.id) then 'friends' when exists(select 1 from game.follows w where w.player=who and w.other=p.id) then 'asked'
 when exists(select 1 from game.follows w where w.player=p.id and w.other=who) then 'asks' else 'none' end,
 -- Only friends see where someone is.
 'place',case when p.seen>clock_timestamp()-interval '45 seconds' and game.friends(who,p.id) then coalesce((select v.name from game.places l join game.venues v on v.id=l.id
 where p.x between l.x1 and l.x2 and p.z between l.z1 and l.z2 order by (l.x2-l.x1)*(l.z2-l.z1),l.min_level limit 1),'Campus') end)
 from game.players p left join game.profiles f on f.player=p.id left join game.groups d on d.id=f.grp
 cross join lateral (select who=p.id or not coalesce(f.private,false) or game.friends(who,p.id) as open) s where p.id=other $$;
create or replace function game.name_only(other uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.id,'name',p.name,'character',p.character,'level',p.level,'about','','department',null,'year','','link','',
 'linkedin','','instagram','','github','','x','','private',false,
 'online',false,'posts','[]'::jsonb,'friend','none','place',null,'hidden',true) from game.players p where p.id=name_only.other $$;

-- The new parts are optional, so a page opened before this change still saves, and leaves them as they are.
drop function public.game_profile(text,text,text,text);
create function public.game_profile(about text,department text,year text,link text,socials jsonb default null) returns void language plpgsql security definer set search_path='' as $$
declare me game.players:=game.playing(); words text:=btrim(coalesce(about,'')); url text:=btrim(coalesce(link,'')); dept text:=nullif(department,'');
 linked text:=coalesce(socials->>'linkedin',''); insta text:=coalesce(socials->>'instagram',''); hub text:=coalesce(socials->>'github',''); tweets text:=coalesce(socials->>'x','');
begin
 if length(words)>200 then raise exception 'Keep it under 200 characters';end if;
 if coalesce(year,'') not in('','1st year','2nd year','3rd year','4th year','Alumni','Staff') then raise exception 'Choose a year from the list';end if;
 if dept is not null and not exists(select 1 from game.groups g where g.id=dept and g.kind='department') then raise exception 'Choose a department from the list';end if;
 if not game.good_link(url) then raise exception 'Links must start with https://';end if;
 if linked !~ '^([A-Za-z0-9%-]{3,100})?$' then raise exception 'That is not a LinkedIn username';end if;
 if insta !~ '^([A-Za-z0-9_](\.?[A-Za-z0-9_]){0,29})?$' or length(insta)>30 then raise exception 'That is not an Instagram username';end if;
 if hub !~ '^([A-Za-z0-9](-?[A-Za-z0-9]){0,38})?$' or length(hub)>39 then raise exception 'That is not a GitHub username';end if;
 if tweets !~ '^[A-Za-z0-9_]{0,15}$' then raise exception 'That is not an X username';end if;
 insert into game.profiles(player,about,grp,year,link) values(me.id,words,dept,coalesce(game_profile.year,''),url)
 on conflict(player) do update set about=excluded.about,grp=excluded.grp,year=excluded.year,link=excluded.link;
 if socials is not null then
 update game.profiles f set linkedin=linked,instagram=insta,github=hub,x=tweets,private=coalesce(socials->'private'='true'::jsonb,false) where f.player=me.id;end if;
end $$;

-- The same as before, with the player's id, so a click on the leaderboard can open their profile.
create or replace function public.game_leaderboard() returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 return (with ranked as (select row_number() over(order by u.points desc,u.xp desc,u.joined,u.id) as rank,
 coalesce(u.seen>clock_timestamp()-interval '45 seconds',false) as here,u.* from game.players u where u.status in('active','kicked'))
 select jsonb_agg(jsonb_build_object('id',r.id,'rank',r.rank,'name',r.name,'level',r.level,'points',r.points,'tokens',r.tokens,
 'online',r.here,'last',floor(extract(epoch from coalesce(r.seen,r.joined))*1000),'me',r.id=p.id) order by r.rank)
 from ranked r where r.rank<=500 or r.here or r.id=p.id);
end $$;

do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in('game'::regnamespace,'public'::regnamespace)
 and (p.pronamespace='game'::regnamespace or p.proname ~ '^game_') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 if f::text !~ '^game\.' then execute format('grant execute on function %s to authenticated',f);end if;
 end loop;
end $$;
