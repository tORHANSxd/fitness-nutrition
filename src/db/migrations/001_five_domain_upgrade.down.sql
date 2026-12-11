-- Rollback for 001_five_domain_upgrade.up.sql
-- Drops new RPCs and new 5-domain tables while restoring legacy public.foods column names and constraints.

DROP FUNCTION IF EXISTS public.apply_meal_preset_v1(date, uuid, text, text);
DROP FUNCTION IF EXISTS public.merge_foods_v2(uuid, uuid);
DROP FUNCTION IF EXISTS public.archive_food_v1(uuid);
DROP FUNCTION IF EXISTS public.batch_update_foods_v2(jsonb);
DROP FUNCTION IF EXISTS public.upsert_daily_log_v1(date, text, boolean, smallint, smallint, jsonb, jsonb, boolean, text);

DROP TABLE IF EXISTS public.daily_log_items;
DROP TABLE IF EXISTS public.daily_logs;
DROP TABLE IF EXISTS public.meal_presets;
DROP TABLE IF EXISTS public.nutrition_targets;
DROP TABLE IF EXISTS public.body_metrics;
DROP TABLE IF EXISTS public.user_profiles;

-- Remove system-seeded foods (if any) and restore legacy foods schema
DELETE FROM public.foods WHERE source = 'system';

ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_kcal_range_check;
ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_protein_range_check;
ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_carbs_range_check;
ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_fat_range_check;
ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_macros_sum_check;
ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_weight_basis_v2_check;
ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_weight_basis_check;
ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_source_check;
ALTER TABLE public.foods DROP CONSTRAINT IF EXISTS foods_source_owner_check;

DROP INDEX IF EXISTS public.idx_foods_slug_unique;
DROP INDEX IF EXISTS public.idx_foods_archived_source_name;
DROP INDEX IF EXISTS public.idx_foods_user_active;

UPDATE public.foods SET source = 'user' WHERE source = 'custom';
ALTER TABLE public.foods ALTER COLUMN source SET DEFAULT 'user';

ALTER TABLE public.foods
  DROP COLUMN IF EXISTS slug,
  DROP COLUMN IF EXISTS aliases;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'protein_g_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN protein_g_per_100g TO protein_per_100g;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'carbs_g_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN carbs_g_per_100g TO carbs_per_100g;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'fat_g_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN fat_g_per_100g TO fat_per_100g;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'fiber_g_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN fiber_g_per_100g TO fiber_per_100g;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'source_carbs_g_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN source_carbs_g_per_100g TO source_carbs_per_100g;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_kcal_per_100g_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_kcal_per_100g_check CHECK (kcal_per_100g >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_protein_per_100g_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_protein_per_100g_check CHECK (protein_per_100g >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_carbs_per_100g_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_carbs_per_100g_check CHECK (carbs_per_100g >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_fat_per_100g_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_fat_per_100g_check CHECK (fat_per_100g >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_weight_basis_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_weight_basis_check CHECK (weight_basis IN ('raw', 'cooked', 'ready_to_eat', 'none'));
  END IF;
END $$;

DROP POLICY IF EXISTS "read public and own foods" ON public.foods;
DROP POLICY IF EXISTS "insert own foods" ON public.foods;
DROP POLICY IF EXISTS "update own foods" ON public.foods;

CREATE POLICY "read public and own foods" ON public.foods
  FOR SELECT TO authenticated
  USING (user_id IS NULL OR user_id = (select auth.uid()));

CREATE POLICY "insert own foods" ON public.foods
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

CREATE POLICY "update own foods" ON public.foods
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
