import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createSignedBackup, parseAndVerifyBackup } from "@/db/backup";
import { readLocalDb, writeLocalDb } from "@/db/localStore";
import {
  BODY_METRIC_COLUMNS,
  DAILY_LOG_WITH_ITEMS_SELECT,
  FOOD_COLUMNS,
  MEAL_PRESET_COLUMNS,
  NUTRITION_TARGET_COLUMNS,
  USER_PROFILE_COLUMNS,
  type BodyMetricRow,
  type DailyLogRow,
  type FoodRow,
  type MealPresetRow,
  type NutritionTargetRow,
  type UserProfileRow,
} from "@/db/schema";
import type { BackupEnvelope } from "@/db/validators";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

export async function exportUserBackupJson(
  user: User,
  client?: SupabaseClient | null,
): Promise<string> {
  const supabase = client === undefined ? getSupabaseClient() : client;

  let profiles: UserProfileRow[] = [];
  let bodyMetrics: BodyMetricRow[] = [];
  let targets: NutritionTargetRow[] = [];
  let customFoods: FoodRow[] = [];
  let presets: MealPresetRow[] = [];
  let dailyLogs: DailyLogRow[] = [];

  if (isLocalPreviewUser(user) || !supabase) {
    const local = readLocalDb(user.id);
    profiles = local.user_profile ? [local.user_profile] : [];
    bodyMetrics = local.body_metrics;
    targets = local.nutrition_targets;
    customFoods = local.custom_foods;
    presets = local.meal_presets;
    dailyLogs = local.daily_logs;
  } else {
    const [pRes, bRes, tRes, fRes, mRes, dRes] = await Promise.all([
      supabase.from("user_profiles").select(USER_PROFILE_COLUMNS).eq("user_id", user.id),
      supabase.from("body_metrics").select(BODY_METRIC_COLUMNS).eq("user_id", user.id).order("recorded_on", { ascending: false }),
      supabase.from("nutrition_targets").select(NUTRITION_TARGET_COLUMNS).eq("user_id", user.id).order("effective_from", { ascending: false }),
      supabase.from("foods").select(FOOD_COLUMNS).eq("user_id", user.id).eq("source", "custom"),
      supabase.from("meal_presets").select(MEAL_PRESET_COLUMNS).eq("user_id", user.id).eq("source", "custom"),
      supabase.from("daily_logs").select(DAILY_LOG_WITH_ITEMS_SELECT).eq("user_id", user.id).order("recorded_on", { ascending: false }),
    ]);

    if (pRes.error) throw pRes.error;
    if (bRes.error) throw bRes.error;
    if (tRes.error) throw tRes.error;
    if (fRes.error) throw fRes.error;
    if (mRes.error) throw mRes.error;
    if (dRes.error) throw dRes.error;

    profiles = (pRes.data ?? []) as UserProfileRow[];
    bodyMetrics = (bRes.data ?? []) as BodyMetricRow[];
    targets = (tRes.data ?? []) as NutritionTargetRow[];
    customFoods = (fRes.data ?? []) as FoodRow[];
    presets = (mRes.data ?? []) as MealPresetRow[];
    dailyLogs = (dRes.data ?? []) as unknown as DailyLogRow[];
  }

  const tables: BackupEnvelope["tables"] = {
    user_profiles: profiles.map((p) => ({
      ...p,
      height_cm: Number(p.height_cm),
      bia_offset_pct: Number(p.bia_offset_pct),
      train_incline_pct: Number(p.train_incline_pct),
      train_speed_kmh: Number(p.train_speed_kmh),
      rest_incline_pct: Number(p.rest_incline_pct),
      rest_speed_kmh: Number(p.rest_speed_kmh),
      baseline_weight_kg: Number(p.baseline_weight_kg),
      baseline_bf_pct: Number(p.baseline_bf_pct),
    })),
    body_metrics: bodyMetrics.map((b) => ({
      recorded_on: b.recorded_on,
      fasted_weight_kg: b.fasted_weight_kg != null ? Number(b.fasted_weight_kg) : null,
      inbody_bf_pct: b.inbody_bf_pct != null ? Number(b.inbody_bf_pct) : null,
      morning_weight_confirmed: Boolean(b.morning_weight_confirmed),
      waist_cm: b.waist_cm != null ? Number(b.waist_cm) : null,
      chest_cm: b.chest_cm != null ? Number(b.chest_cm) : null,
      hip_cm: b.hip_cm != null ? Number(b.hip_cm) : null,
      shoulder_cm: b.shoulder_cm != null ? Number(b.shoulder_cm) : null,
      upper_arm_cm: b.upper_arm_cm != null ? Number(b.upper_arm_cm) : null,
      thigh_cm: b.thigh_cm != null ? Number(b.thigh_cm) : null,
      calf_cm: b.calf_cm != null ? Number(b.calf_cm) : null,
    })),
    nutrition_targets: targets.map((t) => ({
      effective_from: t.effective_from,
      rmr_kcal: Number(t.rmr_kcal),
      tdee_kcal: Number(t.tdee_kcal),
      train_kcal: Number(t.train_kcal),
      train_protein_g: Number(t.train_protein_g),
      train_carbs_g: Number(t.train_carbs_g),
      train_fat_g: Number(t.train_fat_g),
      rest_kcal: Number(t.rest_kcal),
      rest_protein_g: Number(t.rest_protein_g),
      rest_carbs_g: Number(t.rest_carbs_g),
      rest_fat_g: Number(t.rest_fat_g),
      calibration_delta_kcal: Number(t.calibration_delta_kcal),
      reason: t.reason,
    })),
    foods: customFoods.map((f) => ({
      id: f.id,
      source: f.source,
      slug: f.slug,
      name: f.name,
      category: f.category,
      kcal_per_100g: Number(f.kcal_per_100g),
      protein_g_per_100g: Number(f.protein_g_per_100g),
      carbs_g_per_100g: Number(f.carbs_g_per_100g),
      fat_g_per_100g: Number(f.fat_g_per_100g),
      fiber_g_per_100g: f.fiber_g_per_100g != null ? Number(f.fiber_g_per_100g) : null,
      weight_basis: f.weight_basis,
      cooked_raw_ratio: f.cooked_raw_ratio != null ? Number(f.cooked_raw_ratio) : null,
      serving_description: f.serving_description,
      archived_at: f.archived_at,
    })),
    meal_presets: presets.map((m) => ({
      id: m.id,
      name: m.name,
      meal_slot: m.meal_slot,
      items: Array.isArray(m.items) ? m.items : [],
    })),
    daily_logs: dailyLogs.map((d) => ({
      recorded_on: d.recorded_on,
      day_type: d.day_type,
      day_type_overridden: Boolean(d.day_type_overridden),
      resistance_sets: Number(d.resistance_sets),
      cardio_min: Number(d.cardio_min),
      meal_sections: Array.isArray(d.meal_sections) ? d.meal_sections : [],
      completed: Boolean(d.completed),
      notes: d.notes,
      items: (d.daily_log_items ?? []).map((i) => ({
        id: i.id,
        meal_slot: i.meal_slot,
        sort_order: Number(i.sort_order),
        food_id: i.food_id,
        is_ad_hoc: Boolean(i.is_ad_hoc),
        legacy_food_ref: i.legacy_food_ref,
        food_name_snapshot: i.food_name_snapshot,
        food_category_snapshot: i.food_category_snapshot,
        weight_basis_snapshot: i.weight_basis_snapshot,
        weight_g: Number(i.weight_g),
        locked: Boolean(i.locked),
        min_weight_g: i.min_weight_g != null ? Number(i.min_weight_g) : null,
        max_weight_g: i.max_weight_g != null ? Number(i.max_weight_g) : null,
        dine_out_multiplier: Number(i.dine_out_multiplier),
        hidden_oil_g: Number(i.hidden_oil_g),
        snapshot_kcal: Number(i.snapshot_kcal),
        snapshot_protein_g: Number(i.snapshot_protein_g),
        snapshot_carbs_g: Number(i.snapshot_carbs_g),
        snapshot_fat_g: Number(i.snapshot_fat_g),
        snapshot_kcal_per_100g: Number(i.snapshot_kcal_per_100g),
        snapshot_protein_g_per_100g: Number(i.snapshot_protein_g_per_100g),
        snapshot_carbs_g_per_100g: Number(i.snapshot_carbs_g_per_100g),
        snapshot_fat_g_per_100g: Number(i.snapshot_fat_g_per_100g),
      })),
    })),
  };

  const envelope = await createSignedBackup(tables);
  return JSON.stringify(envelope, null, 2);
}

export async function importUserBackupJson(
  user: User,
  rawJson: string,
  client?: SupabaseClient | null,
): Promise<{
  restoredFoods: number;
  restoredBodyMetrics: number;
  restoredTargets: number;
  restoredDailyLogs: number;
}> {
  const envelope = await parseAndVerifyBackup(rawJson);
  const { tables } = envelope;
  const supabase = client === undefined ? getSupabaseClient() : client;
  const now = new Date().toISOString();

  if (isLocalPreviewUser(user) || !supabase) {
    const existing = readLocalDb(user.id);
    const nextProfile = tables.user_profiles[0]
      ? ({
          ...existing.user_profile,
          ...tables.user_profiles[0],
          user_id: user.id,
          updated_at: now,
          created_at: existing.user_profile?.created_at ?? now,
        } as UserProfileRow)
      : existing.user_profile;

    writeLocalDb(user.id, {
      version: 2,
      user_profile: nextProfile,
      body_metrics: tables.body_metrics.map((b) => ({
        id: `local-bm-${b.recorded_on}`,
        user_id: user.id,
        recorded_on: b.recorded_on,
        fasted_weight_kg: b.fasted_weight_kg ?? null,
        inbody_bf_pct: b.inbody_bf_pct ?? null,
        morning_weight_confirmed: b.morning_weight_confirmed,
        waist_cm: b.waist_cm ?? null,
        chest_cm: b.chest_cm ?? null,
        hip_cm: b.hip_cm ?? null,
        shoulder_cm: b.shoulder_cm ?? null,
        upper_arm_cm: b.upper_arm_cm ?? null,
        thigh_cm: b.thigh_cm ?? null,
        calf_cm: b.calf_cm ?? null,
        created_at: now,
        updated_at: now,
      })),
      nutrition_targets: tables.nutrition_targets.map((t) => ({
        id: `local-nt-${t.effective_from}`,
        user_id: user.id,
        ...t,
        created_at: now,
        updated_at: now,
      })),
      custom_foods: tables.foods
        .filter((f) => f.source === "custom")
        .map((f) => ({
          id: f.id,
          user_id: user.id,
          slug: f.slug ?? null,
          source: "custom" as const,
          name: f.name,
          category: f.category,
          kcal_per_100g: f.kcal_per_100g,
          protein_g_per_100g: f.protein_g_per_100g,
          carbs_g_per_100g: f.carbs_g_per_100g,
          fat_g_per_100g: f.fat_g_per_100g,
          fiber_g_per_100g: f.fiber_g_per_100g ?? null,
          source_kcal_per_100g: f.kcal_per_100g,
          source_carbs_g_per_100g: f.carbs_g_per_100g,
          carbohydrate_basis: "available_excluding_fiber",
          effective_energy_basis: "label",
          source_energy_method: "product_label",
          source_quality: "verified_label",
          weight_basis: f.weight_basis,
          cooked_raw_ratio: f.cooked_raw_ratio ?? null,
          serving_description: f.serving_description ?? null,
          aliases: [],
          archived_at: f.archived_at ?? null,
          created_at: now,
          updated_at: now,
        })),
      meal_presets: tables.meal_presets.map((m) => ({
        id: m.id ?? `local-mp-${Date.now()}`,
        user_id: user.id,
        slug: null,
        source: "custom" as const,
        name: m.name,
        meal_slot: m.meal_slot,
        items: m.items,
        archived_at: null,
        created_at: now,
        updated_at: now,
      })),
      daily_logs: tables.daily_logs.map((d) => ({
        id: `local-dl-${d.recorded_on}`,
        user_id: user.id,
        recorded_on: d.recorded_on,
        day_type: d.day_type,
        day_type_overridden: d.day_type_overridden,
        resistance_sets: d.resistance_sets,
        cardio_min: d.cardio_min,
        meal_sections: d.meal_sections,
        completed: d.completed,
        notes: d.notes ?? null,
        created_at: now,
        updated_at: now,
        daily_log_items: d.items.map((i, idx) => ({
          id: i.id ?? `local-item-${idx}`,
          daily_log_id: `local-dl-${d.recorded_on}`,
          user_id: user.id,
          meal_slot: i.meal_slot,
          sort_order: i.sort_order,
          food_id: i.food_id,
          is_ad_hoc: i.is_ad_hoc,
          legacy_food_ref: i.legacy_food_ref ?? null,
          food_name_snapshot: i.food_name_snapshot,
          food_category_snapshot: i.food_category_snapshot,
          weight_basis_snapshot: i.weight_basis_snapshot,
          weight_g: i.weight_g,
          locked: i.locked,
          min_weight_g: i.min_weight_g ?? null,
          max_weight_g: i.max_weight_g ?? null,
          dine_out_multiplier: i.dine_out_multiplier,
          hidden_oil_g: i.hidden_oil_g,
          snapshot_kcal: i.snapshot_kcal,
          snapshot_protein_g: i.snapshot_protein_g,
          snapshot_carbs_g: i.snapshot_carbs_g,
          snapshot_fat_g: i.snapshot_fat_g,
          snapshot_kcal_per_100g: i.snapshot_kcal_per_100g,
          snapshot_protein_g_per_100g: i.snapshot_protein_g_per_100g,
          snapshot_carbs_g_per_100g: i.snapshot_carbs_g_per_100g,
          snapshot_fat_g_per_100g: i.snapshot_fat_g_per_100g,
          created_at: now,
          updated_at: now,
        })),
      })),
    });

    return {
      restoredFoods: tables.foods.length,
      restoredBodyMetrics: tables.body_metrics.length,
      restoredTargets: tables.nutrition_targets.length,
      restoredDailyLogs: tables.daily_logs.length,
    };
  }

  // Restore in dependency order: profile -> foods -> body_metrics -> nutrition_targets -> meal_presets -> daily_logs
  if (tables.user_profiles[0]) {
    const {
      birth_date, height_cm, sex, bia_offset_pct, cycle_days, train_days_per_cycle,
      activity_baseline, cycle_anchor_on, cycle_pattern, train_resistance_sets,
      train_incline_pct, train_speed_kmh, train_cardio_min, rest_incline_pct,
      rest_speed_kmh, rest_cardio_min, calibration_delta_kcal, plan_started_on,
      last_calibrated_on, baseline_weight_kg, baseline_bf_pct, last_bf_updated_on,
    } = tables.user_profiles[0];

    const { error } = await supabase.from("user_profiles").upsert(
      {
        user_id: user.id,
        birth_date, height_cm, sex, bia_offset_pct, cycle_days, train_days_per_cycle,
        activity_baseline, cycle_anchor_on, cycle_pattern, train_resistance_sets,
        train_incline_pct, train_speed_kmh, train_cardio_min, rest_incline_pct,
        rest_speed_kmh, rest_cardio_min, calibration_delta_kcal, plan_started_on,
        last_calibrated_on, baseline_weight_kg, baseline_bf_pct, last_bf_updated_on,
      },
      { onConflict: "user_id" },
    );
    if (error) throw error;
  }

  const customFoods = tables.foods.filter((f) => f.source === "custom");
  if (customFoods.length > 0) {
    const { error } = await supabase.from("foods").upsert(
      customFoods.map((f) => ({
        id: f.id,
        user_id: user.id,
        source: "custom" as const,
        name: f.name,
        category: f.category,
        kcal_per_100g: f.kcal_per_100g,
        protein_g_per_100g: f.protein_g_per_100g,
        carbs_g_per_100g: f.carbs_g_per_100g,
        fat_g_per_100g: f.fat_g_per_100g,
        fiber_g_per_100g: f.fiber_g_per_100g ?? null,
        source_kcal_per_100g: f.kcal_per_100g,
        source_carbs_g_per_100g: f.carbs_g_per_100g,
        weight_basis: f.weight_basis,
        cooked_raw_ratio: f.cooked_raw_ratio ?? null,
        serving_description: f.serving_description ?? null,
        archived_at: f.archived_at ?? null,
      })),
      { onConflict: "id" },
    );
    if (error) throw error;
  }

  if (tables.body_metrics.length > 0) {
    const { error } = await supabase.from("body_metrics").upsert(
      tables.body_metrics.map((b) => ({ user_id: user.id, ...b })),
      { onConflict: "user_id,recorded_on" },
    );
    if (error) throw error;
  }

  if (tables.nutrition_targets.length > 0) {
    const { error } = await supabase.from("nutrition_targets").upsert(
      tables.nutrition_targets.map((t) => ({ user_id: user.id, ...t })),
      { onConflict: "user_id,effective_from" },
    );
    if (error) throw error;
  }

  if (tables.meal_presets.length > 0) {
    const { error } = await supabase.from("meal_presets").upsert(
      tables.meal_presets.map((m) => ({ user_id: user.id, source: "custom" as const, ...m })),
      { onConflict: "id" },
    );
    if (error) throw error;
  }

  for (const log of tables.daily_logs) {
    const { error } = await supabase.rpc("upsert_daily_log_v1", {
      p_recorded_on: log.recorded_on,
      p_day_type: log.day_type,
      p_day_type_overridden: log.day_type_overridden,
      p_resistance_sets: log.resistance_sets,
      p_cardio_min: log.cardio_min,
      p_meal_sections: log.meal_sections,
      p_items: log.items,
      p_completed: log.completed,
      p_notes: log.notes ?? null,
    });
    if (error) throw error;
  }

  return {
    restoredFoods: customFoods.length,
    restoredBodyMetrics: tables.body_metrics.length,
    restoredTargets: tables.nutrition_targets.length,
    restoredDailyLogs: tables.daily_logs.length,
  };
}
