import type { SupabaseClient, User } from "@supabase/supabase-js";
import { readLocalDb, updateLocalDb } from "@/db/localStore";
import { NUTRITION_TARGET_COLUMNS, type NutritionTargetRow } from "@/db/schema";
import { nutritionTargetInputSchema } from "@/db/validators";
import type { DailyTargetsResult } from "@/domain/metabolism";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

export interface UpsertNutritionTargetInput {
  effective_from: string;
  rmr_kcal: number;
  tdee_kcal: number;
  train_kcal: number;
  train_protein_g: number;
  train_carbs_g: number;
  train_fat_g: number;
  rest_kcal: number;
  rest_protein_g: number;
  rest_carbs_g: number;
  rest_fat_g: number;
  calibration_delta_kcal: number;
  reason: string;
}

export function buildNutritionTargetInputFromResult(
  effectiveFrom: string,
  targets: DailyTargetsResult,
  calibrationDeltaKcal: number,
  reason: string,
): UpsertNutritionTargetInput {
  return {
    effective_from: effectiveFrom,
    rmr_kcal: Math.round(targets.rmr.meanRmr * 100) / 100,
    tdee_kcal: Math.round(targets.tdee.weightedAvgTdee * 100) / 100,
    train_kcal: targets.training.kcal,
    train_protein_g: targets.training.proteinG,
    train_carbs_g: targets.training.carbsG,
    train_fat_g: targets.training.fatG,
    rest_kcal: targets.rest.kcal,
    rest_protein_g: targets.rest.proteinG,
    rest_carbs_g: targets.rest.carbsG,
    rest_fat_g: targets.rest.fatG,
    calibration_delta_kcal: Math.round(calibrationDeltaKcal),
    reason,
  };
}

export async function listNutritionTargets(
  user: User,
  limit = 60,
  client?: SupabaseClient | null,
): Promise<NutritionTargetRow[]> {
  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    return [...readLocalDb(user.id).nutrition_targets]
      .sort((a, b) => b.effective_from.localeCompare(a.effective_from))
      .slice(0, limit);
  }

  const { data, error } = await supabase
    .from("nutrition_targets")
    .select(NUTRITION_TARGET_COLUMNS)
    .eq("user_id", user.id)
    .order("effective_from", { ascending: false })
    .limit(limit);

  if (error) {
    throw error;
  }

  const rows = (data ?? []) as NutritionTargetRow[];
  updateLocalDb(user.id, (prev) => ({ ...prev, nutrition_targets: rows }));
  return rows;
}

export async function upsertNutritionTarget(
  user: User,
  input: UpsertNutritionTargetInput,
  client?: SupabaseClient | null,
): Promise<NutritionTargetRow> {
  const validated = nutritionTargetInputSchema.parse(input);
  const now = new Date().toISOString();
  const supabase = client === undefined ? getSupabaseClient() : client;

  if (isLocalPreviewUser(user) || !supabase) {
    let saved: NutritionTargetRow | null = null;
    updateLocalDb(user.id, (prev) => {
      const existing = prev.nutrition_targets.find((r) => r.effective_from === validated.effective_from);
      saved = {
        id: existing?.id ?? `local-nt-${validated.effective_from}`,
        user_id: user.id,
        ...validated,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      return {
        ...prev,
        nutrition_targets: [
          saved,
          ...prev.nutrition_targets.filter((r) => r.effective_from !== validated.effective_from),
        ].sort((a, b) => b.effective_from.localeCompare(a.effective_from)),
      };
    });
    return saved!;
  }

  const { data, error } = await supabase
    .from("nutrition_targets")
    .upsert({ user_id: user.id, ...validated }, { onConflict: "user_id,effective_from" })
    .select(NUTRITION_TARGET_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  const saved = data as NutritionTargetRow;
  updateLocalDb(user.id, (prev) => ({
    ...prev,
    nutrition_targets: [
      saved,
      ...prev.nutrition_targets.filter((r) => r.effective_from !== saved.effective_from),
    ].sort((a, b) => b.effective_from.localeCompare(a.effective_from)),
  }));
  return saved;
}
