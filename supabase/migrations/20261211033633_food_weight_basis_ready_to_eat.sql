-- Extend weight_basis to support 'ready_to_eat' alongside legacy ('raw', 'cooked', 'none'),
-- and add an authenticated safe-merge RPC that migrates historical foodId references before archiving duplicates.

alter table public.foods drop constraint if exists foods_weight_basis_check;
alter table public.foods add constraint foods_weight_basis_check
  check (weight_basis in ('raw', 'cooked', 'ready_to_eat', 'none'));

alter table public.food_overrides drop constraint if exists food_overrides_weight_basis_check;
alter table public.food_overrides add constraint food_overrides_weight_basis_check
  check (weight_basis in ('raw', 'cooked', 'ready_to_eat', 'none'));

create or replace function public.valid_food_snapshot_v2(s jsonb)
returns boolean
language plpgsql
immutable
set search_path to ''
as $$
declare
  k text;
  n numeric;
begin
  if jsonb_typeof(s) is distinct from 'object' or coalesce(s->'version', 'null'::jsonb) not in ('1'::jsonb, '2'::jsonb) then
    return false;
  end if;
  foreach k in array array['kcalPer100g', 'proteinPer100g', 'carbsPer100g', 'fatPer100g'] loop
    if jsonb_typeof(s->k) is distinct from 'number' or (s->>k)::numeric < 0 then
      return false;
    end if;
  end loop;
  if s->'version' = '1'::jsonb then
    return true;
  end if;
  if not (s ?& array['sourceKcalPer100g', 'sourceEnergyMethod', 'macroKcalPer100g', 'effectiveEnergyBasis', 'sourceQuality', 'carbohydrateBasis', 'sourceCarbsPer100g', 'fiberPer100g', 'portionPolicy', 'energyPolicyVersion'])
    or s->>'energyPolicyVersion' is distinct from 'food-energy-v2'
    or coalesce(s->>'effectiveEnergyBasis', '') not in ('label', 'macros')
    or coalesce(s->>'sourceEnergyMethod', '') not in ('product_label', 'food_composition', 'recipe', 'macro_estimate', 'legacy_unknown')
    or coalesce(s->>'sourceQuality', '') not in ('verified_label', 'matched_reference', 'recipe_estimate', 'unverified')
    or coalesce(s->>'carbohydrateBasis', '') not in ('available_excluding_fiber', 'total_including_fiber', 'net_declared', 'unknown')
    or coalesce(s->>'portionPolicy', '') not in ('food', 'fixed_dose')
    or coalesce(s->>'weightBasis', '') not in ('raw', 'cooked', 'ready_to_eat', 'none')
    or jsonb_typeof(s->'name') is distinct from 'string' or coalesce(length(s->>'name'), 0) = 0
    or jsonb_typeof(s->'category') is distinct from 'string' then
    return false;
  end if;
  foreach k in array array['sourceKcalPer100g', 'sourceCarbsPer100g', 'fiberPer100g', 'cookedRawRatio', 'ediblePercent'] loop
    if s->>k is not null and (jsonb_typeof(s->k) is distinct from 'number' or (s->>k)::numeric < 0) then
      return false;
    end if;
  end loop;
  if s->>'cookedRawRatio' is not null and (s->>'cookedRawRatio')::numeric <= 0
    or s->>'ediblePercent' is not null and (s->>'ediblePercent')::numeric not between 0.000000001 and 100 then
    return false;
  end if;
  n := (s->>'proteinPer100g')::numeric * 4 + (s->>'carbsPer100g')::numeric * 4 + (s->>'fatPer100g')::numeric * 9;
  if jsonb_typeof(s->'macroKcalPer100g') is distinct from 'number' or abs((s->>'macroKcalPer100g')::numeric - n) > 0.000001 then
    return false;
  end if;
  if s->>'effectiveEnergyBasis' = 'label' and (s->>'sourceKcalPer100g' is null or s->'sourceKcalPer100g' is distinct from s->'kcalPer100g') then
    return false;
  end if;
  if s->>'carbohydrateBasis' = 'total_including_fiber' and (s->>'fiberPer100g')::numeric > (s->>'sourceCarbsPer100g')::numeric then
    return false;
  end if;
  return true;
exception when others then
  return false;
end
$$;

create or replace function public.import_user_foods_v1(p_rows jsonb, p_atomic boolean default true)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
  u uuid := auth.uid();
  item jsonb;
  k text;
  row_index integer := 0;
  inserted integer := 0;
  errors jsonb := '[]'::jsonb;
begin
  if u is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 10000 then
    raise exception 'rows_must_be_an_array' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    begin
      if jsonb_typeof(item) is distinct from 'object' or coalesce(length(trim(item->>'name')), 0) = 0
        or coalesce(item->>'weight_basis', '') not in ('raw', 'cooked', 'ready_to_eat', 'none') then
        raise exception 'invalid_food_row_%', row_index using errcode = '22023';
      end if;
      foreach k in array array['kcal_per_100g', 'fat_per_100g', 'carbs_per_100g', 'protein_per_100g'] loop
        if jsonb_typeof(item->k) is distinct from 'number' or (item->>k)::numeric < 0 then
          raise exception 'MISSING_OR_INVALID_NUTRIENT_DATA_%', row_index using errcode = '22023';
        end if;
      end loop;
      foreach k in array array['source_kcal_per_100g', 'source_carbs_per_100g', 'fiber_per_100g', 'cooked_raw_ratio'] loop
        if item->>k is not null and (jsonb_typeof(item->k) is distinct from 'number' or (item->>k)::numeric < 0) then
          raise exception 'invalid_food_metadata_%', row_index using errcode = '22023';
        end if;
      end loop;
      if item->>'cooked_raw_ratio' is not null and (item->>'cooked_raw_ratio')::numeric <= 0 then
        raise exception 'invalid_food_yield' using errcode = '22023';
      end if;
      insert into public.foods (
        user_id, name, category, kcal_per_100g, fat_per_100g, carbs_per_100g, protein_per_100g,
        weight_basis, cooked_raw_ratio, source, serving_description,
        source_kcal_per_100g, source_energy_method, effective_energy_basis, source_quality,
        carbohydrate_basis, source_carbs_per_100g, fiber_per_100g, portion_policy
      ) values (
        u,
        trim(item->>'name'),
        item->>'category',
        (item->>'kcal_per_100g')::numeric,
        (item->>'fat_per_100g')::numeric,
        (item->>'carbs_per_100g')::numeric,
        (item->>'protein_per_100g')::numeric,
        item->>'weight_basis',
        (item->>'cooked_raw_ratio')::numeric,
        'user',
        item->>'serving_description',
        (item->>'source_kcal_per_100g')::numeric,
        coalesce(item->>'source_energy_method', 'legacy_unknown'),
        coalesce(item->>'effective_energy_basis', 'macros'),
        coalesce(item->>'source_quality', 'unverified'),
        coalesce(item->>'carbohydrate_basis', 'unknown'),
        (item->>'source_carbs_per_100g')::numeric,
        (item->>'fiber_per_100g')::numeric,
        coalesce(item->>'portion_policy', 'food')
      );
      inserted := inserted + 1;
    exception when others then
      if p_atomic then
        raise;
      end if;
      errors := errors || jsonb_build_array(jsonb_build_object('index', row_index, 'message', sqlerrm));
    end;
    row_index := row_index + 1;
  end loop;
  return jsonb_build_object('inserted', inserted, 'errors', errors);
end
$$;

create or replace function public.merge_user_foods_v1(p_source_food_id uuid, p_target_food_id text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_source_id_text text := p_source_food_id::text;
  v_target_id text := nullif(btrim(p_target_food_id), '');
  v_updated_plans integer := 0;
  v_updated_drafts integer := 0;
  v_updated_templates integer := 0;
  v_archived integer := 0;
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_source_food_id is null or v_target_id is null or v_source_id_text = v_target_id then
    raise exception 'invalid_merge_target' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.foods where id = p_source_food_id and user_id = v_user_id
  ) then
    raise exception 'source_food_not_found' using errcode = '42501';
  end if;

  update public.daily_plans dp
  set meals = (
    select coalesce(jsonb_agg(
      case
        when jsonb_typeof(m->'entries') = 'array' then
          jsonb_set(
            m,
            '{entries}',
            coalesce((
              select jsonb_agg(
                case
                  when e->>'foodId' = v_source_id_text then jsonb_set(e, '{foodId}', to_jsonb(v_target_id))
                  else e
                end
              )
              from jsonb_array_elements(m->'entries') e
            ), '[]'::jsonb)
          )
        else m
      end
    ), '[]'::jsonb)
    from jsonb_array_elements(dp.meals) m
  )
  where dp.user_id = v_user_id
    and jsonb_typeof(dp.meals) = 'array'
    and exists (
      select 1
      from jsonb_array_elements(dp.meals) m,
           jsonb_array_elements(coalesce(m->'entries', '[]'::jsonb)) e
      where e->>'foodId' = v_source_id_text
    );
  get diagnostics v_updated_plans = row_count;

  update public.planner_drafts pd
  set meals = (
    select coalesce(jsonb_agg(
      case
        when jsonb_typeof(m->'entries') = 'array' then
          jsonb_set(
            m,
            '{entries}',
            coalesce((
              select jsonb_agg(
                case
                  when e->>'foodId' = v_source_id_text then jsonb_set(e, '{foodId}', to_jsonb(v_target_id))
                  else e
                end
              )
              from jsonb_array_elements(m->'entries') e
            ), '[]'::jsonb)
          )
        else m
      end
    ), '[]'::jsonb)
    from jsonb_array_elements(pd.meals) m
  ),
  revision = pd.revision + 1
  where pd.user_id = v_user_id
    and jsonb_typeof(pd.meals) = 'array'
    and exists (
      select 1
      from jsonb_array_elements(pd.meals) m,
           jsonb_array_elements(coalesce(m->'entries', '[]'::jsonb)) e
      where e->>'foodId' = v_source_id_text
    );
  get diagnostics v_updated_drafts = row_count;

  update public.planner_templates pt
  set payload = case
    when jsonb_typeof(pt.payload->'meals') = 'array' then
      jsonb_set(
        pt.payload,
        '{meals}',
        coalesce((
          select jsonb_agg(
            case
              when jsonb_typeof(m->'foods') = 'array' then
                jsonb_set(
                  m,
                  '{foods}',
                  coalesce((
                    select jsonb_agg(
                      case
                        when f->>'foodId' = v_source_id_text then jsonb_set(f, '{foodId}', to_jsonb(v_target_id))
                        else f
                      end
                    )
                    from jsonb_array_elements(m->'foods') f
                  ), '[]'::jsonb)
                )
              else m
            end
          )
          from jsonb_array_elements(pt.payload->'meals') m
        ), '[]'::jsonb)
      )
    when jsonb_typeof(pt.payload->'foods') = 'array' then
      jsonb_set(
        pt.payload,
        '{foods}',
        coalesce((
          select jsonb_agg(
            case
              when f->>'foodId' = v_source_id_text then jsonb_set(f, '{foodId}', to_jsonb(v_target_id))
              else f
            end
          )
          from jsonb_array_elements(pt.payload->'foods') f
        ), '[]'::jsonb)
      )
    else pt.payload
  end
  where pt.user_id = v_user_id
    and (
      exists (
        select 1
        from jsonb_array_elements(coalesce(pt.payload->'meals', '[]'::jsonb)) m,
             jsonb_array_elements(coalesce(m->'foods', '[]'::jsonb)) f
        where f->>'foodId' = v_source_id_text
      )
      or exists (
        select 1
        from jsonb_array_elements(coalesce(pt.payload->'foods', '[]'::jsonb)) f
        where f->>'foodId' = v_source_id_text
      )
    );
  get diagnostics v_updated_templates = row_count;

  update public.foods
  set archived_at = coalesce(archived_at, now())
  where id = p_source_food_id
    and user_id = v_user_id;
  get diagnostics v_archived = row_count;

  return jsonb_build_object(
    'sourceFoodId', v_source_id_text,
    'targetFoodId', v_target_id,
    'updatedPlans', v_updated_plans,
    'updatedDrafts', v_updated_drafts,
    'updatedTemplates', v_updated_templates,
    'archivedRows', v_archived
  );
end
$$;

revoke all on function public.merge_user_foods_v1(uuid, text) from public, anon;
grant execute on function public.merge_user_foods_v1(uuid, text) to authenticated;
