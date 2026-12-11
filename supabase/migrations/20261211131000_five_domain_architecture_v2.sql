-- Phase 2 & 3: Five-Domain Orthogonal Schema, Strict Integrity Constraints, Indexes, RLS, and ACID RPCs
-- Purely additive & idempotent (zero DROP/REVOKE statements) for safe online migration.

-- ============================================================================
-- 1. user_profiles (Domain 1: User Profile, Cycle Config & UI Preferences)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  birth_date date NOT NULL DEFAULT '2002-11-07',
  height_cm numeric(5,2) NOT NULL DEFAULT 174 CHECK (height_cm BETWEEN 100 AND 250),
  sex text NOT NULL DEFAULT 'male' CHECK (sex IN ('male', 'female')),
  bia_offset_pct numeric(4,2) NOT NULL DEFAULT 0 CHECK (bia_offset_pct BETWEEN -10 AND 10),
  cycle_days smallint NOT NULL DEFAULT 8 CHECK (cycle_days BETWEEN 1 AND 28),
  train_days_per_cycle smallint NOT NULL DEFAULT 5 CHECK (train_days_per_cycle >= 0 AND train_days_per_cycle <= cycle_days),
  activity_baseline text NOT NULL DEFAULT 'sedentary' CHECK (activity_baseline IN ('sedentary', 'light', 'moderate')),
  cycle_anchor_on date NOT NULL DEFAULT '2026-12-07',
  cycle_pattern text[] NOT NULL DEFAULT ARRAY['train','train','train','rest','train','train','rest','rest']::text[],
  train_resistance_sets smallint NOT NULL DEFAULT 16 CHECK (train_resistance_sets BETWEEN 0 AND 100),
  train_incline_pct numeric(4,1) NOT NULL DEFAULT 10.0 CHECK (train_incline_pct BETWEEN 0 AND 45),
  train_speed_kmh numeric(4,1) NOT NULL DEFAULT 4.0 CHECK (train_speed_kmh BETWEEN 0 AND 25),
  train_cardio_min smallint NOT NULL DEFAULT 20 CHECK (train_cardio_min BETWEEN 0 AND 300),
  rest_incline_pct numeric(4,1) NOT NULL DEFAULT 10.0 CHECK (rest_incline_pct BETWEEN 0 AND 45),
  rest_speed_kmh numeric(4,1) NOT NULL DEFAULT 4.5 CHECK (rest_speed_kmh BETWEEN 0 AND 25),
  rest_cardio_min smallint NOT NULL DEFAULT 40 CHECK (rest_cardio_min BETWEEN 0 AND 300),
  calibration_delta_kcal integer NOT NULL DEFAULT 0 CHECK (calibration_delta_kcal BETWEEN -1500 AND 1500),
  plan_started_on date NOT NULL DEFAULT '2026-12-07',
  last_calibrated_on date,
  baseline_weight_kg numeric(5,2) NOT NULL DEFAULT 88.5 CHECK (baseline_weight_kg BETWEEN 25 AND 300),
  baseline_bf_pct numeric(4,2) NOT NULL DEFAULT 23.3 CHECK (baseline_bf_pct BETWEEN 3 AND 65),
  last_bf_updated_on date,
  locale text CHECK (locale IS NULL OR locale IN ('zh-CN', 'en')),
  time_zone text,
  time_zone_mode text NOT NULL DEFAULT 'auto' CHECK (time_zone_mode IN ('auto', 'fixed')),
  week_starts_on smallint NOT NULL DEFAULT 1 CHECK (week_starts_on BETWEEN 0 AND 6),
  unit_system text NOT NULL DEFAULT 'metric' CHECK (unit_system IN ('metric', 'imperial')),
  energy_unit text NOT NULL DEFAULT 'kcal' CHECK (energy_unit IN ('kcal', 'kj')),
  hour_cycle text NOT NULL DEFAULT 'h23' CHECK (hour_cycle IN ('h12', 'h23')),
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('system', 'light', 'dark')),
  reduce_motion boolean,
  heatmap_palette text NOT NULL DEFAULT 'red-positive' CHECK (heatmap_palette IN ('red-positive', 'green-positive')),
  dismissed_audit_food_ids text[] NOT NULL DEFAULT '{}'::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_profiles_cycle_pattern_valid CHECK (
    cardinality(cycle_pattern) = cycle_days
    AND cycle_pattern <@ ARRAY['train', 'rest']::text[]
  )
);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_profiles TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_profiles' AND policyname = 'own_user_profiles'
  ) THEN
    CREATE POLICY own_user_profiles ON public.user_profiles
      FOR ALL TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'set_user_profiles_updated_at'
  ) THEN
    CREATE TRIGGER set_user_profiles_updated_at
      BEFORE UPDATE ON public.user_profiles
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- ============================================================================
-- 2. body_metrics (Domain 2: Fasted Weight, Body Fat & Circumference Logs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.body_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recorded_on date NOT NULL,
  fasted_weight_kg numeric(5,2) CHECK (fasted_weight_kg IS NULL OR (fasted_weight_kg >= 25 AND fasted_weight_kg <= 300)),
  inbody_bf_pct numeric(4,2) CHECK (inbody_bf_pct IS NULL OR (inbody_bf_pct >= 3 AND inbody_bf_pct <= 65)),
  morning_weight_confirmed boolean NOT NULL DEFAULT true,
  waist_cm numeric(5,2) CHECK (waist_cm IS NULL OR (waist_cm > 0 AND waist_cm <= 300)),
  chest_cm numeric(5,2) CHECK (chest_cm IS NULL OR (chest_cm > 0 AND chest_cm <= 300)),
  hip_cm numeric(5,2) CHECK (hip_cm IS NULL OR (hip_cm > 0 AND hip_cm <= 300)),
  shoulder_cm numeric(5,2) CHECK (shoulder_cm IS NULL OR (shoulder_cm > 0 AND shoulder_cm <= 300)),
  upper_arm_cm numeric(5,2) CHECK (upper_arm_cm IS NULL OR (upper_arm_cm > 0 AND upper_arm_cm <= 300)),
  thigh_cm numeric(5,2) CHECK (thigh_cm IS NULL OR (thigh_cm > 0 AND thigh_cm <= 300)),
  calf_cm numeric(5,2) CHECK (calf_cm IS NULL OR (calf_cm > 0 AND calf_cm <= 300)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT body_metrics_user_recorded_unique UNIQUE (user_id, recorded_on)
);

CREATE INDEX IF NOT EXISTS idx_body_metrics_user_recorded_desc
  ON public.body_metrics (user_id, recorded_on DESC);

ALTER TABLE public.body_metrics ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.body_metrics TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'body_metrics' AND policyname = 'own_body_metrics'
  ) THEN
    CREATE POLICY own_body_metrics ON public.body_metrics
      FOR ALL TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'set_body_metrics_updated_at'
  ) THEN
    CREATE TRIGGER set_body_metrics_updated_at
      BEFORE UPDATE ON public.body_metrics
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- ============================================================================
-- 3. nutrition_targets (Domain 3: Versioned RMR/TDEE & Day Macro Targets)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.nutrition_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  effective_from date NOT NULL,
  rmr_kcal numeric(7,2) NOT NULL CHECK (rmr_kcal > 0 AND rmr_kcal <= 10000),
  tdee_kcal numeric(7,2) NOT NULL CHECK (tdee_kcal > 0 AND tdee_kcal <= 15000),
  train_kcal numeric(7,2) NOT NULL CHECK (train_kcal > 0 AND train_kcal <= 15000),
  train_protein_g numeric(6,2) NOT NULL CHECK (train_protein_g >= 0 AND train_protein_g <= 1000),
  train_carbs_g numeric(6,2) NOT NULL CHECK (train_carbs_g >= 0 AND train_carbs_g <= 2000),
  train_fat_g numeric(6,2) NOT NULL CHECK (train_fat_g >= 0 AND train_fat_g <= 500),
  rest_kcal numeric(7,2) NOT NULL CHECK (rest_kcal > 0 AND rest_kcal <= 15000),
  rest_protein_g numeric(6,2) NOT NULL CHECK (rest_protein_g >= 0 AND rest_protein_g <= 1000),
  rest_carbs_g numeric(6,2) NOT NULL CHECK (rest_carbs_g >= 0 AND rest_carbs_g <= 2000),
  rest_fat_g numeric(6,2) NOT NULL CHECK (rest_fat_g >= 0 AND rest_fat_g <= 500),
  calibration_delta_kcal integer NOT NULL DEFAULT 0 CHECK (calibration_delta_kcal BETWEEN -1500 AND 1500),
  reason text NOT NULL DEFAULT 'calibration',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nutrition_targets_user_effective_unique UNIQUE (user_id, effective_from)
);

CREATE INDEX IF NOT EXISTS idx_nutrition_targets_user_effective_desc
  ON public.nutrition_targets (user_id, effective_from DESC);

ALTER TABLE public.nutrition_targets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nutrition_targets TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'nutrition_targets' AND policyname = 'own_nutrition_targets'
  ) THEN
    CREATE POLICY own_nutrition_targets ON public.nutrition_targets
      FOR ALL TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'set_nutrition_targets_updated_at'
  ) THEN
    CREATE TRIGGER set_nutrition_targets_updated_at
      BEFORE UPDATE ON public.nutrition_targets
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- ============================================================================
-- 4. foods (In-Place Unified Catalog Upgrade) & meal_presets (Domain 4)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'protein_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN protein_per_100g TO protein_g_per_100g;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'carbs_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN carbs_per_100g TO carbs_g_per_100g;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'fat_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN fat_per_100g TO fat_g_per_100g;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'fiber_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN fiber_per_100g TO fiber_g_per_100g;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'foods' AND column_name = 'source_carbs_per_100g'
  ) THEN
    ALTER TABLE public.foods RENAME COLUMN source_carbs_per_100g TO source_carbs_g_per_100g;
  END IF;
END $$;

ALTER TABLE public.foods
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS aliases text[] NOT NULL DEFAULT '{}'::text[];

UPDATE public.foods SET source = 'custom' WHERE source = 'user';
UPDATE public.foods SET weight_basis = 'raw' WHERE weight_basis = 'none';

ALTER TABLE public.foods ALTER COLUMN source SET DEFAULT 'custom';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_kcal_range_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_kcal_range_check CHECK (kcal_per_100g >= 0 AND kcal_per_100g <= 950);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_protein_range_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_protein_range_check CHECK (protein_g_per_100g >= 0 AND protein_g_per_100g <= 105);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_carbs_range_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_carbs_range_check CHECK (carbs_g_per_100g >= 0 AND carbs_g_per_100g <= 105);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_fat_range_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_fat_range_check CHECK (fat_g_per_100g >= 0 AND fat_g_per_100g <= 105);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_macros_sum_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_macros_sum_check CHECK (protein_g_per_100g + carbs_g_per_100g + fat_g_per_100g <= 105);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_weight_basis_v2_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_weight_basis_v2_check CHECK (weight_basis IN ('raw', 'cooked', 'ready_to_eat'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_source_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_source_check CHECK (source IN ('system', 'custom'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.foods'::regclass AND conname = 'foods_source_owner_check') THEN
    ALTER TABLE public.foods ADD CONSTRAINT foods_source_owner_check CHECK (
      (source = 'system' AND user_id IS NULL AND slug IS NOT NULL)
      OR (source = 'custom' AND user_id IS NOT NULL)
    );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_foods_slug_unique
  ON public.foods (slug) WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_foods_archived_source_name
  ON public.foods (archived_at, source, name);

CREATE INDEX IF NOT EXISTS idx_foods_user_active
  ON public.foods (user_id, created_at DESC) WHERE archived_at IS NULL;

-- meal_presets table
CREATE TABLE IF NOT EXISTS public.meal_presets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  slug text,
  source text NOT NULL DEFAULT 'custom' CHECK (source IN ('system', 'custom')),
  name text NOT NULL CHECK (char_length(btrim(name)) > 0),
  meal_slot text NOT NULL DEFAULT 'lunch' CHECK (meal_slot IN ('breakfast', 'lunch', 'snack', 'dinner', 'day')),
  items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array'),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT meal_presets_owner_check CHECK (
    (source = 'system' AND user_id IS NULL AND slug IS NOT NULL)
    OR (source = 'custom' AND user_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_meal_presets_slug_unique
  ON public.meal_presets (slug) WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_meal_presets_user_active
  ON public.meal_presets (user_id, meal_slot) WHERE archived_at IS NULL;

ALTER TABLE public.meal_presets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meal_presets TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meal_presets' AND policyname = 'read_meal_presets'
  ) THEN
    CREATE POLICY read_meal_presets ON public.meal_presets
      FOR SELECT TO authenticated
      USING (source = 'system' OR (select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meal_presets' AND policyname = 'write_own_meal_presets'
  ) THEN
    CREATE POLICY write_own_meal_presets ON public.meal_presets
      FOR INSERT TO authenticated
      WITH CHECK (source = 'custom' AND (select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meal_presets' AND policyname = 'update_own_meal_presets'
  ) THEN
    CREATE POLICY update_own_meal_presets ON public.meal_presets
      FOR UPDATE TO authenticated
      USING (source = 'custom' AND (select auth.uid()) = user_id)
      WITH CHECK (source = 'custom' AND (select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'meal_presets' AND policyname = 'delete_own_meal_presets'
  ) THEN
    CREATE POLICY delete_own_meal_presets ON public.meal_presets
      FOR DELETE TO authenticated
      USING (source = 'custom' AND (select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'set_meal_presets_updated_at'
  ) THEN
    CREATE TRIGGER set_meal_presets_updated_at
      BEFORE UPDATE ON public.meal_presets
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- ============================================================================
-- 5. daily_logs & daily_log_items (Domain 5: Normalized Logs + Immutable Snapshots)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.daily_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recorded_on date NOT NULL,
  day_type text NOT NULL CHECK (day_type IN ('train', 'rest')),
  day_type_overridden boolean NOT NULL DEFAULT false,
  resistance_sets smallint NOT NULL DEFAULT 0 CHECK (resistance_sets BETWEEN 0 AND 100),
  cardio_min smallint NOT NULL DEFAULT 0 CHECK (cardio_min BETWEEN 0 AND 480),
  meal_sections jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(meal_sections) = 'array'),
  completed boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_logs_user_recorded_unique UNIQUE (user_id, recorded_on)
);

CREATE INDEX IF NOT EXISTS idx_daily_logs_user_recorded_desc
  ON public.daily_logs (user_id, recorded_on DESC);

ALTER TABLE public.daily_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_logs TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'daily_logs' AND policyname = 'own_daily_logs'
  ) THEN
    CREATE POLICY own_daily_logs ON public.daily_logs
      FOR ALL TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'set_daily_logs_updated_at'
  ) THEN
    CREATE TRIGGER set_daily_logs_updated_at
      BEFORE UPDATE ON public.daily_logs
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.daily_log_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_log_id uuid NOT NULL REFERENCES public.daily_logs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  meal_slot text NOT NULL DEFAULT 'lunch',
  sort_order smallint NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  food_id uuid REFERENCES public.foods(id) ON DELETE RESTRICT,
  is_ad_hoc boolean NOT NULL DEFAULT false,
  legacy_food_ref text,
  food_name_snapshot text NOT NULL CHECK (char_length(btrim(food_name_snapshot)) > 0),
  food_category_snapshot text NOT NULL DEFAULT '其他',
  weight_basis_snapshot text NOT NULL DEFAULT 'raw' CHECK (weight_basis_snapshot IN ('raw', 'cooked', 'ready_to_eat')),
  weight_g numeric(8,2) NOT NULL CHECK (weight_g >= 0 AND weight_g <= 10000),
  locked boolean NOT NULL DEFAULT false,
  min_weight_g numeric(8,2) CHECK (min_weight_g IS NULL OR min_weight_g >= 0),
  max_weight_g numeric(8,2) CHECK (max_weight_g IS NULL OR max_weight_g >= 0),
  dine_out_multiplier numeric(4,2) NOT NULL DEFAULT 1.00 CHECK (dine_out_multiplier BETWEEN 0.50 AND 3.00),
  hidden_oil_g numeric(5,2) NOT NULL DEFAULT 0 CHECK (hidden_oil_g BETWEEN 0 AND 200),
  snapshot_kcal numeric(10,4) NOT NULL CHECK (snapshot_kcal >= 0 AND snapshot_kcal <= 50000),
  snapshot_protein_g numeric(9,4) NOT NULL CHECK (snapshot_protein_g >= 0 AND snapshot_protein_g <= 5000),
  snapshot_carbs_g numeric(9,4) NOT NULL CHECK (snapshot_carbs_g >= 0 AND snapshot_carbs_g <= 5000),
  snapshot_fat_g numeric(9,4) NOT NULL CHECK (snapshot_fat_g >= 0 AND snapshot_fat_g <= 5000),
  snapshot_kcal_per_100g numeric(6,2) NOT NULL DEFAULT 0 CHECK (snapshot_kcal_per_100g BETWEEN 0 AND 950),
  snapshot_protein_g_per_100g numeric(6,2) NOT NULL DEFAULT 0 CHECK (snapshot_protein_g_per_100g BETWEEN 0 AND 105),
  snapshot_carbs_g_per_100g numeric(6,2) NOT NULL DEFAULT 0 CHECK (snapshot_carbs_g_per_100g BETWEEN 0 AND 105),
  snapshot_fat_g_per_100g numeric(6,2) NOT NULL DEFAULT 0 CHECK (snapshot_fat_g_per_100g BETWEEN 0 AND 105),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_daily_log_items_daily_log_id
  ON public.daily_log_items (daily_log_id, meal_slot, sort_order);

CREATE INDEX IF NOT EXISTS idx_daily_log_items_food_id
  ON public.daily_log_items (food_id) WHERE food_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_daily_log_items_user_log
  ON public.daily_log_items (user_id, daily_log_id);

ALTER TABLE public.daily_log_items ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_log_items TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'daily_log_items' AND policyname = 'own_daily_log_items'
  ) THEN
    CREATE POLICY own_daily_log_items ON public.daily_log_items
      FOR ALL TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'set_daily_log_items_updated_at'
  ) THEN
    CREATE TRIGGER set_daily_log_items_updated_at
      BEFORE UPDATE ON public.daily_log_items
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;

-- ============================================================================
-- 6. Transactional RPCs (Parameterized, Search-Path Hardened, Atomic)
-- ============================================================================

-- 6.1 Update legacy import_user_foods_v1 to use renamed *_g_per_100g columns & 'custom'
CREATE OR REPLACE FUNCTION public.import_user_foods_v1(p_rows jsonb, p_atomic boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  u uuid := auth.uid();
  item jsonb;
  k text;
  row_index integer := 0;
  inserted integer := 0;
  errors jsonb := '[]'::jsonb;
  v_basis text;
BEGIN
  IF u IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) > 10000 THEN
    RAISE EXCEPTION 'rows_must_be_an_array' USING ERRCODE = '22023';
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    BEGIN
      v_basis := CASE WHEN item->>'weight_basis' = 'none' THEN 'raw' ELSE COALESCE(item->>'weight_basis', '') END;
      IF jsonb_typeof(item) IS DISTINCT FROM 'object'
        OR COALESCE(length(trim(item->>'name')), 0) = 0
        OR v_basis NOT IN ('raw', 'cooked', 'ready_to_eat') THEN
        RAISE EXCEPTION 'invalid_food_row_%', row_index USING ERRCODE = '22023';
      END IF;

      FOREACH k IN ARRAY ARRAY['kcal_per_100g', 'fat_per_100g', 'carbs_per_100g', 'protein_per_100g'] LOOP
        IF jsonb_typeof(item->k) IS DISTINCT FROM 'number' OR (item->>k)::numeric < 0 THEN
          RAISE EXCEPTION 'MISSING_OR_INVALID_NUTRIENT_DATA_%', row_index USING ERRCODE = '22023';
        END IF;
      END LOOP;

      INSERT INTO public.foods (
        user_id, name, category, kcal_per_100g, fat_g_per_100g, carbs_g_per_100g, protein_g_per_100g,
        weight_basis, cooked_raw_ratio, source, serving_description,
        source_kcal_per_100g, source_energy_method, effective_energy_basis, source_quality,
        carbohydrate_basis, source_carbs_g_per_100g, fiber_g_per_100g, portion_policy
      ) VALUES (
        u,
        trim(item->>'name'),
        item->>'category',
        (item->>'kcal_per_100g')::numeric,
        (item->>'fat_per_100g')::numeric,
        (item->>'carbs_per_100g')::numeric,
        (item->>'protein_per_100g')::numeric,
        v_basis,
        (item->>'cooked_raw_ratio')::numeric,
        'custom',
        item->>'serving_description',
        (item->>'source_kcal_per_100g')::numeric,
        COALESCE(item->>'source_energy_method', 'legacy_unknown'),
        COALESCE(item->>'effective_energy_basis', 'macros'),
        COALESCE(item->>'source_quality', 'unverified'),
        COALESCE(item->>'carbohydrate_basis', 'unknown'),
        (item->>'source_carbs_per_100g')::numeric,
        (item->>'fiber_per_100g')::numeric,
        COALESCE(item->>'portion_policy', 'food')
      );
      inserted := inserted + 1;
    EXCEPTION WHEN OTHERS THEN
      IF p_atomic THEN
        RAISE;
      END IF;
      errors := errors || jsonb_build_array(jsonb_build_object('index', row_index, 'message', SQLERRM));
    END;
    row_index := row_index + 1;
  END LOOP;

  RETURN jsonb_build_object('inserted', inserted, 'errors', errors);
END
$$;

-- 6.2 Atomic Daily Log + Items Upsert
CREATE OR REPLACE FUNCTION public.upsert_daily_log_v1(
  p_recorded_on date,
  p_day_type text,
  p_day_type_overridden boolean,
  p_resistance_sets smallint,
  p_cardio_min smallint,
  p_meal_sections jsonb,
  p_items jsonb,
  p_completed boolean DEFAULT false,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_log public.daily_logs%ROWTYPE;
  v_item jsonb;
  v_idx integer := 0;
  v_food_id uuid;
  v_items_json jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF p_recorded_on IS NULL OR p_day_type NOT IN ('train', 'rest') THEN
    RAISE EXCEPTION 'invalid_daily_log_header' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_meal_sections) IS DISTINCT FROM 'array' OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'invalid_daily_log_payload' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.daily_logs (
    user_id, recorded_on, day_type, day_type_overridden,
    resistance_sets, cardio_min, meal_sections, completed, notes
  ) VALUES (
    v_user_id, p_recorded_on, p_day_type, COALESCE(p_day_type_overridden, false),
    COALESCE(p_resistance_sets, 0), COALESCE(p_cardio_min, 0), p_meal_sections,
    COALESCE(p_completed, false), p_notes
  )
  ON CONFLICT (user_id, recorded_on) DO UPDATE SET
    day_type = EXCLUDED.day_type,
    day_type_overridden = EXCLUDED.day_type_overridden,
    resistance_sets = EXCLUDED.resistance_sets,
    cardio_min = EXCLUDED.cardio_min,
    meal_sections = EXCLUDED.meal_sections,
    completed = EXCLUDED.completed,
    notes = EXCLUDED.notes
  RETURNING * INTO v_log;

  DELETE FROM public.daily_log_items
  WHERE daily_log_id = v_log.id AND user_id = v_user_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_food_id := NULL;
    IF NULLIF(v_item->>'food_id', '') IS NOT NULL THEN
      v_food_id := (v_item->>'food_id')::uuid;
      IF NOT EXISTS (
        SELECT 1 FROM public.foods f
        WHERE f.id = v_food_id AND (f.source = 'system' OR f.user_id = v_user_id)
      ) THEN
        RAISE EXCEPTION 'food_not_accessible' USING ERRCODE = '42501';
      END IF;
    END IF;

    INSERT INTO public.daily_log_items (
      id, daily_log_id, user_id, meal_slot, sort_order, food_id,
      is_ad_hoc, legacy_food_ref, food_name_snapshot, food_category_snapshot,
      weight_basis_snapshot, weight_g, locked, min_weight_g, max_weight_g,
      dine_out_multiplier, hidden_oil_g,
      snapshot_kcal, snapshot_protein_g, snapshot_carbs_g, snapshot_fat_g,
      snapshot_kcal_per_100g, snapshot_protein_g_per_100g, snapshot_carbs_g_per_100g, snapshot_fat_g_per_100g
    ) VALUES (
      CASE
        WHEN COALESCE(v_item->>'id', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (v_item->>'id')::uuid
        ELSE gen_random_uuid()
      END,
      v_log.id,
      v_user_id,
      COALESCE(NULLIF(v_item->>'meal_slot', ''), 'lunch'),
      COALESCE((v_item->>'sort_order')::smallint, v_idx::smallint),
      v_food_id,
      COALESCE((v_item->>'is_ad_hoc')::boolean, v_food_id IS NULL),
      NULLIF(v_item->>'legacy_food_ref', ''),
      v_item->>'food_name_snapshot',
      COALESCE(NULLIF(v_item->>'food_category_snapshot', ''), '其他'),
      COALESCE(NULLIF(v_item->>'weight_basis_snapshot', ''), 'raw'),
      (v_item->>'weight_g')::numeric,
      COALESCE((v_item->>'locked')::boolean, false),
      (v_item->>'min_weight_g')::numeric,
      (v_item->>'max_weight_g')::numeric,
      COALESCE((v_item->>'dine_out_multiplier')::numeric, 1.00),
      COALESCE((v_item->>'hidden_oil_g')::numeric, 0),
      (v_item->>'snapshot_kcal')::numeric,
      (v_item->>'snapshot_protein_g')::numeric,
      (v_item->>'snapshot_carbs_g')::numeric,
      (v_item->>'snapshot_fat_g')::numeric,
      COALESCE((v_item->>'snapshot_kcal_per_100g')::numeric, 0),
      COALESCE((v_item->>'snapshot_protein_g_per_100g')::numeric, 0),
      COALESCE((v_item->>'snapshot_carbs_g_per_100g')::numeric, 0),
      COALESCE((v_item->>'snapshot_fat_g_per_100g')::numeric, 0)
    );
    v_idx := v_idx + 1;
  END LOOP;

  SELECT COALESCE(jsonb_agg(to_jsonb(i) ORDER BY i.meal_slot, i.sort_order), '[]'::jsonb)
  INTO v_items_json
  FROM public.daily_log_items i
  WHERE i.daily_log_id = v_log.id;

  RETURN to_jsonb(v_log) || jsonb_build_object('items', v_items_json);
END
$$;

GRANT EXECUTE ON FUNCTION public.upsert_daily_log_v1(date, text, boolean, smallint, smallint, jsonb, jsonb, boolean, text) TO authenticated;

-- 6.3 Atomic Batch Update for Custom Foods (e.g., Audit Auto-Fix)
CREATE OR REPLACE FUNCTION public.batch_update_foods_v2(p_updates jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_entry jsonb;
  v_food_id uuid;
  v_updated_ids uuid[] := '{}'::uuid[];
  v_row public.foods%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_updates) IS DISTINCT FROM 'array' OR jsonb_array_length(p_updates) > 500 THEN
    RAISE EXCEPTION 'updates_must_be_an_array' USING ERRCODE = '22023';
  END IF;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_updates) LOOP
    v_food_id := (v_entry->>'id')::uuid;
    UPDATE public.foods
    SET
      name = COALESCE(NULLIF(btrim(v_entry->>'name'), ''), name),
      kcal_per_100g = COALESCE((v_entry->>'kcal_per_100g')::numeric, kcal_per_100g),
      source_kcal_per_100g = CASE
        WHEN v_entry ? 'kcal_per_100g' THEN (v_entry->>'kcal_per_100g')::numeric
        ELSE source_kcal_per_100g
      END,
      protein_g_per_100g = COALESCE((v_entry->>'protein_g_per_100g')::numeric, protein_g_per_100g),
      carbs_g_per_100g = COALESCE((v_entry->>'carbs_g_per_100g')::numeric, carbs_g_per_100g),
      fat_g_per_100g = COALESCE((v_entry->>'fat_g_per_100g')::numeric, fat_g_per_100g),
      weight_basis = COALESCE(NULLIF(v_entry->>'weight_basis', ''), weight_basis)
    WHERE id = v_food_id
      AND user_id = v_user_id
      AND source = 'custom'
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'custom_food_not_found_%', v_food_id USING ERRCODE = '42501';
    END IF;
    v_updated_ids := array_append(v_updated_ids, v_row.id);
  END LOOP;

  RETURN jsonb_build_object(
    'updatedCount', COALESCE(array_length(v_updated_ids, 1), 0),
    'updatedIds', to_jsonb(v_updated_ids)
  );
END
$$;

GRANT EXECUTE ON FUNCTION public.batch_update_foods_v2(jsonb) TO authenticated;

-- 6.4 Soft Archive Food RPC
CREATE OR REPLACE FUNCTION public.archive_food_v1(p_food_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_row public.foods%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.foods
  SET archived_at = COALESCE(archived_at, now())
  WHERE id = p_food_id
    AND user_id = v_user_id
    AND source = 'custom'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'custom_food_not_found' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object('id', v_row.id, 'archived_at', v_row.archived_at);
END
$$;

GRANT EXECUTE ON FUNCTION public.archive_food_v1(uuid) TO authenticated;

-- 6.5 Safe Merge Duplicate Food RPC (Migrates food_id references while preserving snapshot_*)
CREATE OR REPLACE FUNCTION public.merge_foods_v2(p_source_food_id uuid, p_target_food_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_updated_items integer := 0;
  v_updated_presets integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF p_source_food_id IS NULL OR p_target_food_id IS NULL OR p_source_food_id = p_target_food_id THEN
    RAISE EXCEPTION 'invalid_merge_target' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.foods WHERE id = p_source_food_id AND user_id = v_user_id AND source = 'custom'
  ) THEN
    RAISE EXCEPTION 'source_food_not_found' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.foods WHERE id = p_target_food_id AND (source = 'system' OR user_id = v_user_id)
  ) THEN
    RAISE EXCEPTION 'target_food_not_found' USING ERRCODE = '42501';
  END IF;

  UPDATE public.daily_log_items
  SET food_id = p_target_food_id
  WHERE user_id = v_user_id
    AND food_id = p_source_food_id;
  GET DIAGNOSTICS v_updated_items = ROW_COUNT;

  UPDATE public.meal_presets mp
  SET items = (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN item->>'food_id' = p_source_food_id::text
          THEN jsonb_set(item, '{food_id}', to_jsonb(p_target_food_id::text))
        ELSE item
      END
    ), '[]'::jsonb)
    FROM jsonb_array_elements(mp.items) item
  )
  WHERE mp.user_id = v_user_id
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(mp.items) item
      WHERE item->>'food_id' = p_source_food_id::text
    );
  GET DIAGNOSTICS v_updated_presets = ROW_COUNT;

  UPDATE public.foods
  SET archived_at = COALESCE(archived_at, now())
  WHERE id = p_source_food_id
    AND user_id = v_user_id
    AND source = 'custom';

  RETURN jsonb_build_object(
    'sourceFoodId', p_source_food_id,
    'targetFoodId', p_target_food_id,
    'updatedItems', v_updated_items,
    'updatedPresets', v_updated_presets
  );
END
$$;

GRANT EXECUTE ON FUNCTION public.merge_foods_v2(uuid, uuid) TO authenticated;

-- 6.6 Atomic Apply Meal Preset RPC (Snapshots current catalog macros at write time)
CREATE OR REPLACE FUNCTION public.apply_meal_preset_v1(
  p_recorded_on date,
  p_preset_id uuid,
  p_target_meal_slot text DEFAULT NULL,
  p_day_type text DEFAULT 'train'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_preset public.meal_presets%ROWTYPE;
  v_log_id uuid;
  v_entry jsonb;
  v_food public.foods%ROWTYPE;
  v_slot text;
  v_weight_g numeric;
  v_mult numeric;
  v_sort integer := 0;
  v_inserted integer := 0;
  v_default_sections jsonb := '[
    {"id":"breakfast","name":"早餐","ratio":0.25,"eating_out_multiplier":false,"hidden_oil_15g":false},
    {"id":"lunch","name":"午餐","ratio":0.35,"eating_out_multiplier":false,"hidden_oil_15g":false},
    {"id":"snack","name":"加餐","ratio":0.10,"eating_out_multiplier":false,"hidden_oil_15g":false},
    {"id":"dinner","name":"晚餐","ratio":0.30,"eating_out_multiplier":false,"hidden_oil_15g":false}
  ]'::jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;
  IF p_day_type NOT IN ('train', 'rest') THEN
    RAISE EXCEPTION 'invalid_day_type' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_preset
  FROM public.meal_presets
  WHERE id = p_preset_id
    AND archived_at IS NULL
    AND (source = 'system' OR user_id = v_user_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'meal_preset_not_found' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.daily_logs (
    user_id, recorded_on, day_type, day_type_overridden, meal_sections
  ) VALUES (
    v_user_id, p_recorded_on, p_day_type, false, v_default_sections
  )
  ON CONFLICT (user_id, recorded_on) DO UPDATE SET
    updated_at = now()
  RETURNING id INTO v_log_id;

  v_slot := COALESCE(NULLIF(p_target_meal_slot, ''), CASE WHEN v_preset.meal_slot = 'day' THEN 'lunch' ELSE v_preset.meal_slot END);

  SELECT COALESCE(MAX(sort_order), -1) + 1 INTO v_sort
  FROM public.daily_log_items
  WHERE daily_log_id = v_log_id AND meal_slot = v_slot;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(v_preset.items) LOOP
    SELECT * INTO v_food
    FROM public.foods
    WHERE id = (v_entry->>'food_id')::uuid
      AND (source = 'system' OR user_id = v_user_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'preset_food_not_found' USING ERRCODE = '22023';
    END IF;

    v_weight_g := COALESCE((v_entry->>'weight_g')::numeric, 100);
    v_mult := COALESCE((v_entry->>'dine_out_multiplier')::numeric, 1.00);

    INSERT INTO public.daily_log_items (
      daily_log_id, user_id, meal_slot, sort_order, food_id,
      is_ad_hoc, food_name_snapshot, food_category_snapshot, weight_basis_snapshot,
      weight_g, locked, dine_out_multiplier, hidden_oil_g,
      snapshot_kcal, snapshot_protein_g, snapshot_carbs_g, snapshot_fat_g,
      snapshot_kcal_per_100g, snapshot_protein_g_per_100g, snapshot_carbs_g_per_100g, snapshot_fat_g_per_100g
    ) VALUES (
      v_log_id,
      v_user_id,
      COALESCE(NULLIF(p_target_meal_slot, ''), NULLIF(v_entry->>'meal_slot', ''), v_slot),
      v_sort::smallint,
      v_food.id,
      false,
      v_food.name,
      v_food.category,
      v_food.weight_basis,
      v_weight_g,
      COALESCE((v_entry->>'locked')::boolean, false),
      v_mult,
      0,
      round(v_weight_g / 100.0 * v_food.kcal_per_100g * v_mult, 4),
      round(v_weight_g / 100.0 * v_food.protein_g_per_100g * v_mult, 4),
      round(v_weight_g / 100.0 * v_food.carbs_g_per_100g * v_mult, 4),
      round(v_weight_g / 100.0 * v_food.fat_g_per_100g * v_mult, 4),
      v_food.kcal_per_100g,
      v_food.protein_g_per_100g,
      v_food.carbs_g_per_100g,
      v_food.fat_g_per_100g
    );

    v_sort := v_sort + 1;
    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'daily_log_id', v_log_id,
    'recorded_on', p_recorded_on,
    'inserted_count', v_inserted
  );
END
$$;

GRANT EXECUTE ON FUNCTION public.apply_meal_preset_v1(date, uuid, text, text) TO authenticated;
