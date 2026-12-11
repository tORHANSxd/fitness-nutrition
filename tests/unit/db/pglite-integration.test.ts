// @vitest-environment node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { buildSystemFoodsSeedSql } from "@/db/seeds/systemFoods";

const TEST_USER_ID = "792cc586-8a43-4a78-98e0-27e50fff6828";

async function createSeededLegacyPglite(): Promise<PGlite> {
  const db = new PGlite();

  // Minimal auth shim matching Supabase auth.users, auth.uid(), and roles
  await db.exec(`
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
    INSERT INTO auth.users (id) VALUES ('${TEST_USER_ID}');

    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE AS $$ SELECT '${TEST_USER_ID}'::uuid $$;

    CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      NEW.updated_at = now();
      RETURN NEW;
    END $$;

    CREATE TABLE public.profiles (
      id uuid PRIMARY KEY,
      email text,
      display_name text,
      sex text,
      birth_year integer,
      height_cm numeric(6,2),
      starting_weight_kg numeric(6,2),
      preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
      locale text,
      time_zone text,
      time_zone_mode text NOT NULL DEFAULT 'auto',
      week_starts_on smallint NOT NULL DEFAULT 1,
      unit_system text NOT NULL DEFAULT 'metric',
      energy_unit text NOT NULL DEFAULT 'kcal',
      hour_cycle text NOT NULL DEFAULT 'h23',
      theme text NOT NULL DEFAULT 'system',
      reduce_motion boolean,
      heatmap_palette text NOT NULL DEFAULT 'red-positive',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE public.body_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      plan_date date NOT NULL,
      weight_kg numeric(6,2),
      body_fat_pct numeric(5,2),
      morning_weight_confirmed boolean,
      waist_cm numeric(6,2),
      chest_cm numeric(6,2),
      hip_cm numeric(6,2),
      shoulder_cm numeric(6,2),
      upper_arm_cm numeric(6,2),
      thigh_cm numeric(6,2),
      calf_cm numeric(6,2),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (user_id, plan_date)
    );

    CREATE TABLE public.foods (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
      name text NOT NULL,
      category text NOT NULL,
      kcal_per_100g numeric(8,2) NOT NULL CHECK (kcal_per_100g >= 0),
      fat_per_100g numeric(8,2) NOT NULL CHECK (fat_per_100g >= 0),
      carbs_per_100g numeric(8,2) NOT NULL CHECK (carbs_per_100g >= 0),
      protein_per_100g numeric(8,2) NOT NULL CHECK (protein_per_100g >= 0),
      weight_basis text NOT NULL CHECK (weight_basis IN ('raw', 'cooked', 'ready_to_eat', 'none')),
      cooked_raw_ratio numeric(8,3),
      serving_description text,
      source text NOT NULL DEFAULT 'user',
      archived_at timestamptz,
      source_kcal_per_100g numeric,
      source_energy_method text NOT NULL DEFAULT 'legacy_unknown',
      effective_energy_basis text NOT NULL DEFAULT 'macros',
      source_quality text NOT NULL DEFAULT 'unverified',
      carbohydrate_basis text NOT NULL DEFAULT 'unknown',
      source_carbs_per_100g numeric,
      fiber_per_100g numeric,
      portion_policy text NOT NULL DEFAULT 'food',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE public.user_plan_protocols (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      effective_from date NOT NULL,
      schema_version smallint NOT NULL DEFAULT 3,
      config jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE public.planner_templates (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      template_type text NOT NULL,
      name text NOT NULL,
      payload jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE public.daily_plans (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      plan_date date NOT NULL,
      profile jsonb NOT NULL,
      meals jsonb NOT NULL,
      result jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (user_id, plan_date)
    );

    CREATE TABLE public.daily_checkins (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      plan_date date NOT NULL,
      actual jsonb NOT NULL,
      target jsonb,
      completed boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (user_id, plan_date)
    );
  `);

  const customFoodId = "c42c0810-d121-405d-a310-3d10fa46ef55";
  await db.exec(`
    INSERT INTO public.profiles (id, sex, birth_year, height_cm, starting_weight_kg)
    VALUES ('${TEST_USER_ID}', 'male', 2002, 174, 88.5);

    INSERT INTO public.body_logs (user_id, plan_date, weight_kg, body_fat_pct, morning_weight_confirmed)
    VALUES ('${TEST_USER_ID}', '2026-12-11', 88.5, 23.3, true);

    INSERT INTO public.foods (id, user_id, name, category, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, weight_basis, source)
    VALUES ('${customFoodId}', '${TEST_USER_ID}', '自定义糙米混合', '主食', 336, 8.22, 71.95, 1.7, 'raw', 'user');

    INSERT INTO public.user_plan_protocols (user_id, effective_from, schema_version, config)
    VALUES ('${TEST_USER_ID}', '2026-11-05', 3, '{"dailyTarget":{"kcal":2000,"protein":170,"carbs":200,"fat":58}}'::jsonb);

    INSERT INTO public.daily_plans (user_id, plan_date, profile, meals, result)
    VALUES (
      '${TEST_USER_ID}',
      '2026-12-11',
      '{"workoutType":"chest"}'::jsonb,
      '[{"id":"lunch","name":"午餐","ratio":0.4,"entries":[{"id":"e1","foodId":"${customFoodId}","grams":100,"locked":false,"foodSnapshot":{"name":"自定义糙米混合","category":"主食","weightBasis":"raw","kcalPer100g":336,"proteinPer100g":8.22,"carbsPer100g":71.95,"fatPer100g":1.7}}]}]'::jsonb,
      '{}'::jsonb
    );

    INSERT INTO public.daily_checkins (user_id, plan_date, actual, target, completed)
    VALUES (
      '${TEST_USER_ID}',
      '2026-06-08',
      '{"totalsSnapshot":{"kcal":2100,"protein":160,"carbs":220,"fat":64}}'::jsonb,
      '{"kcal":2100}'::jsonb,
      true
    );
  `);

  return db;
}

describe("PGlite 5-Domain Schema, Migration, Security & Transaction Integration", () => {
  it("runs up/down migrations cleanly, verifies parity, and enforces security & ACID transactions", async () => {
    const db = await createSeededLegacyPglite();

    const up001 = await readFile(resolve(process.cwd(), "src/db/migrations/001_five_domain_upgrade.up.sql"), "utf8");
    const up002 = await readFile(resolve(process.cwd(), "src/db/migrations/002_migrate_legacy_data.up.sql"), "utf8");
    const down002 = await readFile(resolve(process.cwd(), "src/db/migrations/002_migrate_legacy_data.down.sql"), "utf8");
    const down001 = await readFile(resolve(process.cwd(), "src/db/migrations/001_five_domain_upgrade.down.sql"), "utf8");

    await db.exec(up001);
    await db.exec(up002);

    // 1. Verify system seeds + preserved custom food
    const foodCounts = await db.query<{ source: string; cnt: string }>(
      "SELECT source, count(*)::text AS cnt FROM public.foods GROUP BY source ORDER BY source",
    );
    expect(foodCounts.rows).toEqual([
      { source: "custom", cnt: "1" },
      { source: "system", cnt: "46" },
    ]);

    // 2. Idempotent seed re-run must not overwrite custom user food
    await db.exec(buildSystemFoodsSeedSql());
    const customCheck = await db.query<{ name: string }>(
      "SELECT name FROM public.foods WHERE id = 'c42c0810-d121-405d-a310-3d10fa46ef55'",
    );
    expect(customCheck.rows[0]?.name).toBe("自定义糙米混合");

    // 3. Idempotent morning weight UPSERT on (user_id, recorded_on)
    await db.exec(`
      INSERT INTO public.body_metrics (user_id, recorded_on, fasted_weight_kg, inbody_bf_pct)
      VALUES ('${TEST_USER_ID}', '2026-12-11', 87.9, 23.1)
      ON CONFLICT (user_id, recorded_on) DO UPDATE SET
        fasted_weight_kg = EXCLUDED.fasted_weight_kg,
        inbody_bf_pct = EXCLUDED.inbody_bf_pct;
    `);
    const bmRes = await db.query<{ cnt: string; fasted_weight_kg: string }>(
      "SELECT count(*)::text AS cnt, max(fasted_weight_kg)::text AS fasted_weight_kg FROM public.body_metrics WHERE recorded_on = '2026-12-11'",
    );
    expect(bmRes.rows[0]?.cnt).toBe("1");
    expect(Number(bmRes.rows[0]?.fasted_weight_kg)).toBe(87.9);

    // 4. Modifying foods must NOT alter historical daily_log_items snapshots
    await db.exec(`
      UPDATE public.foods
      SET kcal_per_100g = 900, protein_g_per_100g = 0, carbs_g_per_100g = 0, fat_g_per_100g = 100
      WHERE id = 'c42c0810-d121-405d-a310-3d10fa46ef55';
    `);
    const snapRes = await db.query<{ snapshot_kcal: string; snapshot_protein_g: string }>(
      `SELECT i.snapshot_kcal::text, i.snapshot_protein_g::text
       FROM public.daily_log_items i
       JOIN public.daily_logs d ON d.id = i.daily_log_id
       WHERE d.recorded_on = '2026-12-11'`,
    );
    expect(Number(snapRes.rows[0]?.snapshot_kcal)).toBe(336);
    expect(Number(snapRes.rows[0]?.snapshot_protein_g)).toBe(8.22);

    // 5. Hard DELETE on referenced food is blocked by ON DELETE RESTRICT (23503), soft-archive succeeds & keeps history
    await expect(
      db.exec("DELETE FROM public.foods WHERE id = 'c42c0810-d121-405d-a310-3d10fa46ef55'"),
    ).rejects.toThrow();

    await db.exec("SELECT public.archive_food_v1('c42c0810-d121-405d-a310-3d10fa46ef55')");
    const activeCustom = await db.query<{ cnt: string }>(
      "SELECT count(*)::text AS cnt FROM public.foods WHERE source = 'custom' AND archived_at IS NULL",
    );
    expect(activeCustom.rows[0]?.cnt).toBe("0");

    const archivedHistoryStillReadable = await db.query<{ food_name_snapshot: string; snapshot_kcal: string }>(
      `SELECT i.food_name_snapshot, i.snapshot_kcal::text
       FROM public.daily_log_items i
       JOIN public.daily_logs d ON d.id = i.daily_log_id
       WHERE d.recorded_on = '2026-12-11'`,
    );
    expect(archivedHistoryStillReadable.rows[0]?.food_name_snapshot).toBe("自定义糙米混合");
    expect(Number(archivedHistoryStillReadable.rows[0]?.snapshot_kcal)).toBe(336);

    // 6. SQL CHECK constraints reject out-of-range kcal / macros / weight / bf
    await expect(
      db.exec(`
        INSERT INTO public.foods (user_id, source, name, category, kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g, weight_basis)
        VALUES ('${TEST_USER_ID}', 'custom', 'BadKcal', '主食', 1200, 10, 10, 10, 'raw')
      `),
    ).rejects.toThrow();

    await expect(
      db.exec(`
        INSERT INTO public.foods (user_id, source, name, category, kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g, weight_basis)
        VALUES ('${TEST_USER_ID}', 'custom', 'BadMacros', '主食', 400, 50, 40, 20, 'raw')
      `),
    ).rejects.toThrow();

    await expect(
      db.exec(`
        INSERT INTO public.body_metrics (user_id, recorded_on, fasted_weight_kg)
        VALUES ('${TEST_USER_ID}', '2026-12-12', 12)
      `),
    ).rejects.toThrow();

    // 7. Atomic batch_update_foods_v2 rolls back completely if second item fails CHECK
    const f1 = await db.query<{ id: string }>(
      `INSERT INTO public.foods (user_id, source, name, category, kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g, weight_basis)
       VALUES ('${TEST_USER_ID}', 'custom', 'F1', '主食', 100, 5, 20, 0, 'raw') RETURNING id`,
    );
    const f2 = await db.query<{ id: string }>(
      `INSERT INTO public.foods (user_id, source, name, category, kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g, weight_basis)
       VALUES ('${TEST_USER_ID}', 'custom', 'F2', '主食', 100, 5, 20, 0, 'raw') RETURNING id`,
    );

    await expect(
      db.exec(`
        SELECT public.batch_update_foods_v2('[
          {"id": "${f1.rows[0].id}", "kcal_per_100g": 150},
          {"id": "${f2.rows[0].id}", "kcal_per_100g": 9999}
        ]'::jsonb)
      `),
    ).rejects.toThrow();

    const f1AfterRollback = await db.query<{ kcal_per_100g: string }>(
      `SELECT kcal_per_100g::text FROM public.foods WHERE id = '${f1.rows[0].id}'`,
    );
    expect(Number(f1AfterRollback.rows[0]?.kcal_per_100g)).toBe(100); // Rolled back!

    // 8. Atomic upsert_daily_log_v1 rolls back completely if any item violates CHECK
    await expect(
      db.exec(`
        SELECT public.upsert_daily_log_v1(
          '2026-12-12'::date,
          'train',
          false,
          16::smallint,
          20::smallint,
          '[{"id":"lunch","name":"午餐","ratio":1,"eating_out_multiplier":false,"hidden_oil_15g":false}]'::jsonb,
          '[{"meal_slot":"lunch","sort_order":0,"food_id":null,"is_ad_hoc":true,"food_name_snapshot":"Bad","food_category_snapshot":"其他","weight_basis_snapshot":"raw","weight_g":-5,"locked":false,"dine_out_multiplier":1,"hidden_oil_g":0,"snapshot_kcal":0,"snapshot_protein_g":0,"snapshot_carbs_g":0,"snapshot_fat_g":0,"snapshot_kcal_per_100g":0,"snapshot_protein_g_per_100g":0,"snapshot_carbs_g_per_100g":0,"snapshot_fat_g_per_100g":0}]'::jsonb
        )
      `),
    ).rejects.toThrow();

    const failedLogCheck = await db.query<{ cnt: string }>(
      "SELECT count(*)::text AS cnt FROM public.daily_logs WHERE recorded_on = '2026-12-12'",
    );
    expect(failedLogCheck.rows[0]?.cnt).toBe("0");

    // 8b. Atomic apply_meal_preset_v1: valid preset writes snapshot; invalid food rolls back whole preset
    const sysRice = await db.query<{ id: string }>(
      "SELECT id FROM public.foods WHERE slug = 'cn-rice-white-raw'",
    );
    const validPreset = await db.query<{ id: string }>(
      `INSERT INTO public.meal_presets (user_id, source, name, meal_slot, items)
       VALUES ('${TEST_USER_ID}', 'custom', '标准午餐', 'lunch', $1::jsonb) RETURNING id`,
      [JSON.stringify([{ meal_slot: "lunch", food_id: sysRice.rows[0].id, food_name: "大米", weight_g: 100 }])],
    );
    await db.exec(`SELECT public.apply_meal_preset_v1('2026-12-13'::date, '${validPreset.rows[0].id}'::uuid, 'lunch', 'train')`);
    const appliedItems = await db.query<{ snapshot_kcal: string }>(
      `SELECT i.snapshot_kcal::text FROM public.daily_log_items i
       JOIN public.daily_logs d ON d.id = i.daily_log_id WHERE d.recorded_on = '2026-12-13'`,
    );
    expect(Number(appliedItems.rows[0]?.snapshot_kcal)).toBe(346);

    const brokenPreset = await db.query<{ id: string }>(
      `INSERT INTO public.meal_presets (user_id, source, name, meal_slot, items)
       VALUES ('${TEST_USER_ID}', 'custom', '坏餐卡', 'lunch', $1::jsonb) RETURNING id`,
      [JSON.stringify([
        { meal_slot: "lunch", food_id: sysRice.rows[0].id, food_name: "大米", weight_g: 100 },
        { meal_slot: "lunch", food_id: "00000000-0000-0000-0000-000000000999", food_name: "不存在", weight_g: 100 },
      ])],
    );
    await expect(
      db.exec(`SELECT public.apply_meal_preset_v1('2026-12-14'::date, '${brokenPreset.rows[0].id}'::uuid, 'lunch', 'train')`),
    ).rejects.toThrow();
    const rolledBackPresetLog = await db.query<{ cnt: string }>(
      "SELECT count(*)::text AS cnt FROM public.daily_logs WHERE recorded_on = '2026-12-14'",
    );
    expect(rolledBackPresetLog.rows[0]?.cnt).toBe("0");

    // 9. Test clean rollback (down002 + down001)
    await db.exec(down002);
    await db.exec(down001);
    const legacyFoodsStillIntact = await db.query<{ cnt: string }>(
      "SELECT count(*)::text AS cnt FROM public.foods WHERE id = 'c42c0810-d121-405d-a310-3d10fa46ef55'",
    );
    expect(legacyFoodsStillIntact.rows[0]?.cnt).toBe("1");

    await db.close();
  }, 30000);
});
