-- D1 apply: correct the 27 Monk's table coordinates (old -> new)
-- Conditional on the recorded OLD values: a table that was moved by anyone since is not overwritten and fails the 27-row assertion.
-- Replace __LOCATION_ID__ with the explicit location uuid (never "first location of the slug").
-- Runs as ONE statement: any failed assertion rolls everything back. Idempotent.
do $$
declare
  v_loc uuid := '__LOCATION_ID__';
  v_n int;
  v_done int;
begin
  if not exists (select 1 from public.locations where id = v_loc) then
    raise exception 'Location % does not exist', v_loc;
  end if;

  select count(*) into v_done
  from public.dining_tables t
  join (values
      ('T15', 13.194, 8.075),
      ('T16', 23.792, 8.075),
      ('T17', 34.319, 8.075),
      ('T18', 44.773, 8.075),
      ('T19', 55.227, 8.075),
      ('T14', 11.752, 23.216),
      ('T13', 20.764, 23.216),
      ('T12', 29.704, 23.216),
      ('T11', 38.572, 23.216),
      ('T10', 47.513, 23.216),
      ('T9', 56.525, 23.216),
      ('T6', 29.128, 36.77),
      ('T7', 38.789, 36.77),
      ('T8', 48.45, 36.77),
      ('T5', 5.984, 48.45),
      ('T4', 5.984, 60.346),
      ('T3', 5.984, 71.882),
      ('T2', 5.984, 83.057),
      ('T1', 5.984, 92.934),
      ('B1', 12.112, 55.804),
      ('B2', 12.112, 60.13),
      ('B3', 12.112, 64.456),
      ('B4', 12.112, 68.782),
      ('B5', 12.112, 73.396),
      ('B6', 12.112, 78.01),
      ('B7', 12.112, 82.552),
      ('B8', 12.112, 87.239)
  ) as v(label, nx, ny) on t.label = v.label
  where t.location_id = v_loc and t.position_x = v.nx and t.position_y = v.ny;
  if v_done = 27 then
    raise notice 'already applied: all 27 tables are at the target coordinates';
    return;
  end if;

  update public.dining_tables t
  set position_x = v.nx, position_y = v.ny
  from (values
      ('T15', 13.194, 8.075, 22, 10),
      ('T16', 23.792, 8.075, 38, 10),
      ('T17', 34.319, 8.075, 54, 10),
      ('T18', 44.773, 8.075, 70, 10),
      ('T19', 55.227, 8.075, 86, 10),
      ('T14', 11.752, 23.216, 20, 34),
      ('T13', 20.764, 23.216, 34, 34),
      ('T12', 29.704, 23.216, 48, 34),
      ('T11', 38.572, 23.216, 62, 34),
      ('T10', 47.513, 23.216, 76, 34),
      ('T9', 56.525, 23.216, 90, 34),
      ('T6', 29.128, 36.77, 40, 56),
      ('T7', 38.789, 36.77, 55, 56),
      ('T8', 48.45, 36.77, 70, 56),
      ('T5', 5.984, 48.45, 8, 16),
      ('T4', 5.984, 60.346, 8, 30),
      ('T3', 5.984, 71.882, 8, 44),
      ('T2', 5.984, 83.057, 8, 58),
      ('T1', 5.984, 92.934, 8, 72),
      ('B1', 12.112, 55.804, 8, 90),
      ('B2', 12.112, 60.13, 19, 90),
      ('B3', 12.112, 64.456, 30, 90),
      ('B4', 12.112, 68.782, 41, 90),
      ('B5', 12.112, 73.396, 52, 90),
      ('B6', 12.112, 78.01, 63, 90),
      ('B7', 12.112, 82.552, 74, 90),
      ('B8', 12.112, 87.239, 85, 90)
  ) as v(label, nx, ny, ox, oy)
  where t.location_id = v_loc
    and t.label = v.label
    and t.position_x = v.ox
    and t.position_y = v.oy;
  get diagnostics v_n = row_count;
  if v_n <> 27 then
    raise exception 'Expected to update exactly 27 tables, updated %. Nothing was changed.', v_n;
  end if;
end
$$;
