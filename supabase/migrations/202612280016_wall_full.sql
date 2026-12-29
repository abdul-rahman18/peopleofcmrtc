-- The garden wall holds 260 plates (MARKS.count in src/game/plan.ts). A later name would be saved and never drawn.
create function game.wall_has_room() returns trigger language plpgsql set search_path='' as $$
begin
 if new.slot>=260 then raise exception 'The garden wall is full';end if;
 return new;
end $$;
create trigger wall_has_room before insert on game.marks for each row execute function game.wall_has_room();
revoke all on function game.wall_has_room() from public,anon,authenticated;
