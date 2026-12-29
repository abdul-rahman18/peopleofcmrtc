-- A football goal pays on top of the sport minutes. The ball is simulated in the player's browser, so the
-- server cannot see the goal. It bounds what a claim is worth: on the ground, a gap between claims, a daily limit.
-- The amounts are GOAL in src/game/tips.ts.
alter table game.players add column goal_at timestamptz;
create function public.game_goal() returns jsonb language plpgsql security definer set search_path='' as $$
declare p game.players:=game.playing();
begin
 perform game.arrived(p);
 if p.activity<>'football' or not game.inside('ground',p.x,p.z) then raise exception 'Score on the football pitch';end if;
 if p.tired then raise exception 'You are too tired to earn. Eat something at the canteen';end if;
 if p.goal_at>clock_timestamp()-interval '10 seconds' then raise exception 'Goal rewards are at least 10 seconds apart';end if;
 if (select times from game.ledger where player=p.id and day=game.today() and kind='goal' and ref='football')>=15 then
 raise exception 'You have had all 15 goal rewards for today';end if;
 update game.players u set goal_at=clock_timestamp() where u.id=p.id;
 perform game.pay(p.id,'goal','football',1,10,3,0);
 return game.view(p.id);
end $$;
revoke all on function public.game_goal() from public,anon,authenticated;
grant execute on function public.game_goal() to authenticated;
