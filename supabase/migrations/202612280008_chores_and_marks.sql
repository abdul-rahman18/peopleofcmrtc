-- Entry levels, chores picked by the server, clothes, and the remembrance board.
update game.places set min_level=case id when 'library' then 2 else 3 end where id in('library','gym');
-- The hall is above the library, and positions have no height here, so it shares the library's floor plan.
insert into game.places select 'auditorium',x1,x2,z1,z2,3 from game.places where id='library';

-- places, points, xp, times a day, seconds
insert into game.chores values
('wipe-boards','{block-a,block-b,block-c}',8,8,2,10),('straighten-benches','{block-a,block-b,block-c}',8,8,2,10),
('clear-tables','{canteen}',8,8,2,10),('pin-notices','{campus}',6,6,2,6),('rack-weights','{gym}',12,12,2,12),
('collect-balls','{ground}',6,6,2,8),('set-chairs','{auditorium}',12,12,2,12),('check-lamps','{campus}',6,6,2,8);
-- What each player can do now. The server picks, so nobody can choose the easy ones.
create table game.picks(player uuid primary key references game.players on delete cascade,campus_day bigint not null,
 chores text[] not null,done text[] not null default '{}');
-- Four random chores the player's level allows, new each campus day (15 minutes) and once all four are done.
create function game.deal(who uuid) returns void language plpgsql set search_path='' as $$
declare p game.players; k game.picks; now_day bigint:=floor(extract(epoch from clock_timestamp())/900);
begin
 select * into k from game.picks where player=who;
 if k.campus_day=now_day and not k.chores<@k.done then return;end if;
 select * into p from game.players where id=who for update;
 if p.id is null then return;end if;
 select * into k from game.picks where player=who;
 if k.campus_day=now_day and not k.chores<@k.done then return;end if;
 -- Work already under way stays on the list.
 if p.chore=any(k.chores) and p.chore<>all(k.done) and p.chore_at>clock_timestamp()-interval '10 minutes' then return;end if;
 insert into game.picks as old(player,campus_day,chores)
 select who,now_day,coalesce(array_agg(q.id order by q.n),'{}') from (
 -- Chores that were not on the last list come first.
 select c.id,row_number() over(order by c.id=any(coalesce(k.chores,'{}')),random()) as n from game.chores c
 where exists(select 1 from game.places g where g.id=any(c.places) and g.min_level<=p.level)
 and c.per_day>coalesce((select l.times from game.ledger l where l.player=who and l.day=game.today() and l.kind='chore' and l.ref=c.id),0)) q where q.n<=4
 on conflict(player) do update set campus_day=excluded.campus_day,chores=excluded.chores,done='{}';
end $$;
create function game.chore_list(who uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'done',c.id=any(k.done),'perDay',c.per_day) order by q.n)
 from game.picks k,unnest(k.chores) with ordinality q(id,n) join game.chores c on c.id=q.id where k.player=who),'[]') $$;
create or replace function game.playing() returns game.players language plpgsql set search_path='' as $$
declare p game.players;
begin
 select * into p from game.players where id=game.caller() for update;
 if p.id is null then raise exception 'Choose a character first';end if;
 if p.status='kicked' and p.kicked_until<=clock_timestamp() then
 update game.players set status='active',reason='',kicked_until=null where id=p.id returning * into p;end if;
 if p.status<>'active' then
 raise exception '%',case p.status when 'pending' then 'An admin has to approve you first' else 'An admin removed you from the game' end;end if;
 perform game.deal(p.id);
 return p;
end $$;
create or replace function game.view(who uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',who,'name',p.name,'character',p.character,'level',coalesce(p.level,1),'xp',coalesce(p.xp,0),
 'points',coalesce(p.points,0),'tokens',coalesce(p.tokens,0),'energy',round(coalesce(p.energy,100),1),'tired',coalesce(p.tired,false),
 'stats',jsonb_build_object('strength',round(coalesce(p.strength,0),1),'stamina',round(coalesce(p.stamina,0),1),'agility',round(coalesce(p.agility,0),1)),
 'choresToday',coalesce((select jsonb_object_agg(ref,times) from game.ledger where player=who and day=game.today() and kind='chore'),'{}'),
 'chores',game.chore_list(who),
 'status',case when p.status='kicked' and p.kicked_until<=clock_timestamp() then 'active' else coalesce(p.status,'active') end,
 'reason',coalesce(p.reason,''),'admin',exists(select 1 from game.admins a where a.id=who),
 -- The Google account's name, offered once to someone who has not joined yet.
 'suggested',case when p.id is null then game.google_name(who) end,
 'serverTime',floor(extract(epoch from clock_timestamp())*1000))
 from (select who) w left join game.players p on p.id=w.who $$;
create or replace function public.game_me() returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare who uuid:=game.caller();
begin
 perform game.deal(who);
 return game.view(who);
end $$;
create or replace function game.chore_place(p game.players,chore text) returns game.chores language plpgsql stable set search_path='' as $$
declare c game.chores;
begin
 select * into c from game.chores where id=chore_place.chore;
 if c.id is null then raise exception 'Unknown chore';end if;
 if not exists(select 1 from game.picks k where k.player=p.id and c.id=any(k.chores) and c.id<>all(k.done)) then raise exception 'That chore is not on your list right now';end if;
 perform game.arrived(p);
 if not exists(select 1 from game.places g where g.id=any(c.places) and game.inside(g.id,p.x,p.z) and g.min_level<=p.level) then raise exception 'Go to the right place for this chore';end if;
 if (select times from game.ledger where player=p.id and day=game.today() and kind='chore' and ref=c.id)>=c.per_day then raise exception 'You have done this chore enough today';end if;
 return c;
end $$;
create or replace function public.game_chore(chore text) returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing(); c game.chores:=game.chore_place(p,game_chore.chore);
begin
 if p.chore is distinct from c.id or p.chore_at<clock_timestamp()-interval '10 minutes' then raise exception 'Start the chore first';end if;
 if p.chore_at>clock_timestamp()-make_interval(secs=>c.seconds) then raise exception 'The work is not finished yet';end if;
 update game.players u set chore=null where u.id=p.id;
 perform game.pay(p.id,'chore',c.id,1,0,c.points,c.xp);
 update game.picks k set done=k.done||c.id where k.player=p.id;
 perform game.deal(p.id);
 return game.view(p.id);
end $$;

-- A character from the known list, and plain colours for the clothes. Anything else is dropped.
create function game.looks(looks jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_strip_nulls(jsonb_build_object('model',case when looks->>'model' in('arjun','ananya','dev','meera','kabir','sana','rahul','priya') then looks->>'model' else 'arjun' end,
 'top',case when looks->>'top' ~ '^#[0-9a-fA-F]{6}$' then lower(looks->>'top') end,
 'bottom',case when looks->>'bottom' ~ '^#[0-9a-fA-F]{6}$' then lower(looks->>'bottom') end)) $$;
create or replace function public.game_join(name text,looks jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=game.caller(); p game.players; label text; doubt boolean;
begin
 -- Only a known character is ever saved, because every other player's game loads it.
 looks:=game.looks(game_join.looks);
 if exists(select 1 from game.players q where q.id=who) then
 p:=game.playing();
 if regexp_replace(btrim(game_join.name),'\s+',' ','g') is distinct from p.name and game_join.name is distinct from p.name then raise exception 'Your name stays the same after you join. An admin can correct it.';end if;
 update game.players q set character=game_join.looks where q.id=who;
 else
 if exists(select 1 from game.barred b where b.email=game.email_key(who)) then raise exception 'An admin removed you from the game';end if;
 label:=game.real_name(game_join.name);doubt:=game.doubtful(label);
 insert into game.players(id,name,character,status,reason) select who,label,game_join.looks,case when approval or doubt then 'pending' else 'active' end,
 case when doubt then 'An admin is checking your name. This page opens by itself once they let you in.' else '' end from game.settings;
 end if;
 perform game.deal(who);
 return game.view(who);
exception when unique_violation then raise exception 'Someone already has that name. Add your surname or initial.';
end $$;
create function public.game_look(looks jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 update game.players u set character=game.looks(game_look.looks) where u.id=p.id;
 return game.view(p.id);
end $$;

-- The remembrance board: one mark for each player, kept for good. Only an admin can take one down or put it back.
create table game.marks(slot int primary key check(slot>=0),player uuid not null unique references game.players on delete cascade,
 text text not null,color text not null,made timestamptz not null default clock_timestamp(),hidden boolean not null default false);
create function game.mark(m game.marks,viewer uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('slot',m.slot,'name',p.name,'text',m.text,'color',m.color,'model',p.character->>'model','mine',m.player=viewer,'hidden',m.hidden)
 from game.players p where p.id=m.player $$;
-- Hidden marks show only to the player who left them and to admins.
create function public.game_marks() returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing(); boss boolean:=exists(select 1 from game.admins a where a.id=p.id);
begin
 return coalesce((select jsonb_agg(game.mark(m,p.id) order by m.slot) from game.marks m join game.players u on u.id=m.player
 where boss or m.player=p.id or (not m.hidden and u.status<>'banned')),'[]');
end $$;
create function public.game_leave_mark(text text,color text) returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing(); m game.marks; label text:=btrim(regexp_replace(coalesce(game_leave_mark.text,''),'[[:cntrl:][:space:]\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad\u034f\u115f\u1160\u2800\u3164\uffa0]+',' ','g'));
begin
 if length(label) not between 1 and 60 then raise exception 'Write 1 to 60 letters';end if;
 if label !~ '[[:alnum:]]' then raise exception 'Write at least one letter or number';end if;
 if (game_leave_mark.color ~ '^#[0-9a-fA-F]{6}$') is not true then raise exception 'Choose a colour';end if;
 if regexp_replace(lower(label),'[^a-z]','','g') ~ '(fuck|asshole|dickhead|shithead|cunt|pornstar|madar?chod|behen?chod|bhenchod|bhosdi)'
 or regexp_split_to_array(lower(label),'[^a-z]+') && array['chutiya','chutya','chutia','gandu','gaandu','sex','sexy','porn','cock','penis','boobs','ass','shit','slut','whore','rape','bitch','bitches','bastard','randi','lavda','lauda','lawda','lund','modda','dengey','lanja','puku','kutta','kamina','harami','bsdk']
 then raise exception 'Keep it kind. Everyone will see this for good.';end if;
 -- One at a time, so two players never get the same place.
 perform pg_advisory_xact_lock(hashtext('game.marks'));
 if exists(select 1 from game.marks o where o.player=p.id) then raise exception 'You have already left your mark. It stays for good.';end if;
 insert into game.marks(slot,player,text,color) select coalesce(max(o.slot)+1,0),p.id,label,lower(game_leave_mark.color) from game.marks o returning * into m;
 return game.mark(m,p.id);
end $$;
create function public.game_admin_mark(slot int,keep boolean) returns void language plpgsql security definer set search_path='' as $$
declare who uuid:=game.admin();
begin
 update game.marks m set hidden=not coalesce(game_admin_mark.keep,true) where m.slot=game_admin_mark.slot;
 if not found then raise exception 'That mark is gone';end if;
 insert into game.admin_log(admin,action,target) values(who,case when coalesce(keep,true) then 'keep mark' else 'hide mark' end,'place '||(game_admin_mark.slot+1));
end $$;

alter table game.picks enable row level security;
alter table game.marks enable row level security;
do $$ declare f regprocedure;begin
 for f in select p.oid::regprocedure from pg_proc p where p.pronamespace in('game'::regnamespace,'public'::regnamespace)
 and (p.pronamespace='game'::regnamespace or p.proname ~ '^game_') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 if f::text !~ '^game\.' then execute format('grant execute on function %s to authenticated',f);end if;
 end loop;
end $$;
