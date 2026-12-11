import type { SupabaseClient, User } from "@supabase/supabase-js";
import { readLocalDb, updateLocalDb } from "@/db/localStore";
import { isUuid, mapFoodRowToCatalog } from "@/db/repositories/mappers";
import { FOOD_COLUMNS, MEAL_PRESET_COLUMNS, type FoodRow, type MealPresetRow } from "@/db/schema";
import { createFoodInputSchema, mealPresetInputSchema, updateFoodPatchSchema } from "@/db/validators";
import {
  GLOBAL_CORE_FOODS,
  type CatalogFoodItem,
  type FoodCategory,
  type FoodWeightBasis,
} from "@/domain/globalFoods";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

export interface CreateCustomFoodInput {
  name: string;
  category: FoodCategory | string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number | null;
  weightBasis: FoodWeightBasis;
  cookedRawRatio?: number | null;
  servingDescription?: string | null;
}

export interface UpdateCustomFoodPatch {
  name?: string;
  kcalPer100g?: number;
  proteinPer100g?: number;
  carbsPer100g?: number;
  fatPer100g?: number;
  weightBasis?: FoodWeightBasis;
}

export interface CatalogLoadResult {
  systemFoods: CatalogFoodItem[];
  customFoods: CatalogFoodItem[];
  slugToId: Map<string, string>;
}

function normalizeBasis(basis: FoodWeightBasis): "raw" | "cooked" | "ready_to_eat" {
  return basis === "cooked" || basis === "ready_to_eat" ? basis : "raw";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function listCatalogFoods(
  user: User,
  client?: SupabaseClient | null,
): Promise<CatalogLoadResult> {
  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    const localCustom = readLocalDb(user.id)
      .custom_foods.filter((r) => r.archived_at == null)
      .map(mapFoodRowToCatalog);
    return {
      systemFoods: GLOBAL_CORE_FOODS,
      customFoods: localCustom,
      slugToId: new Map(),
    };
  }

  const { data, error } = await supabase
    .from("foods")
    .select(FOOD_COLUMNS)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  const rows = (data ?? []) as FoodRow[];
  const systemFoods: CatalogFoodItem[] = [];
  const customFoods: CatalogFoodItem[] = [];
  const customRows: FoodRow[] = [];
  const slugToId = new Map<string, string>();

  for (const row of rows) {
    if (row.slug) {
      slugToId.set(row.slug, row.id);
    }
    const mapped = mapFoodRowToCatalog(row);
    if (row.source === "system") {
      systemFoods.push(mapped);
    } else {
      customFoods.push(mapped);
      customRows.push(row);
    }
  }

  updateLocalDb(user.id, (prev) => ({ ...prev, custom_foods: customRows }));

  return {
    systemFoods: systemFoods.length > 0 ? systemFoods : GLOBAL_CORE_FOODS,
    customFoods,
    slugToId,
  };
}

export async function createCustomFood(
  user: User,
  input: CreateCustomFoodInput,
  client?: SupabaseClient | null,
): Promise<CatalogFoodItem> {
  const validated = createFoodInputSchema.parse({
    name: input.name.trim(),
    category: input.category,
    kcal_per_100g: round2(input.kcalPer100g),
    protein_g_per_100g: round2(input.proteinPer100g),
    carbs_g_per_100g: round2(input.carbsPer100g),
    fat_g_per_100g: round2(input.fatPer100g),
    fiber_g_per_100g: input.fiberPer100g != null ? round2(input.fiberPer100g) : null,
    weight_basis: normalizeBasis(input.weightBasis),
    cooked_raw_ratio: input.cookedRawRatio ?? null,
    serving_description: input.servingDescription ?? null,
  });

  const supabase = client === undefined ? getSupabaseClient() : client;
  const now = new Date().toISOString();

  if (isLocalPreviewUser(user) || !supabase) {
    const row: FoodRow = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      user_id: user.id,
      slug: null,
      source: "custom",
      name: validated.name,
      category: validated.category,
      kcal_per_100g: validated.kcal_per_100g,
      protein_g_per_100g: validated.protein_g_per_100g,
      carbs_g_per_100g: validated.carbs_g_per_100g,
      fat_g_per_100g: validated.fat_g_per_100g,
      fiber_g_per_100g: validated.fiber_g_per_100g ?? null,
      source_kcal_per_100g: validated.kcal_per_100g,
      source_carbs_g_per_100g: validated.carbs_g_per_100g,
      carbohydrate_basis: "available_excluding_fiber",
      effective_energy_basis: "label",
      source_energy_method: "product_label",
      source_quality: "verified_label",
      weight_basis: validated.weight_basis,
      cooked_raw_ratio: validated.cooked_raw_ratio ?? null,
      serving_description: validated.serving_description ?? null,
      aliases: [],
      archived_at: null,
      created_at: now,
      updated_at: now,
    };
    updateLocalDb(user.id, (prev) => ({ ...prev, custom_foods: [row, ...prev.custom_foods] }));
    return mapFoodRowToCatalog(row);
  }

  const { data, error } = await supabase
    .from("foods")
    .insert({
      user_id: user.id,
      source: "custom",
      name: validated.name,
      category: validated.category,
      kcal_per_100g: validated.kcal_per_100g,
      protein_g_per_100g: validated.protein_g_per_100g,
      carbs_g_per_100g: validated.carbs_g_per_100g,
      fat_g_per_100g: validated.fat_g_per_100g,
      fiber_g_per_100g: validated.fiber_g_per_100g ?? null,
      source_kcal_per_100g: validated.kcal_per_100g,
      source_carbs_g_per_100g: validated.carbs_g_per_100g,
      carbohydrate_basis: "available_excluding_fiber",
      effective_energy_basis: "label",
      source_energy_method: "product_label",
      source_quality: "verified_label",
      weight_basis: validated.weight_basis,
      cooked_raw_ratio: validated.cooked_raw_ratio ?? null,
      serving_description: validated.serving_description ?? null,
      portion_policy: "food",
    })
    .select(FOOD_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  const saved = data as FoodRow;
  updateLocalDb(user.id, (prev) => ({
    ...prev,
    custom_foods: [saved, ...prev.custom_foods.filter((i) => i.id !== saved.id)],
  }));
  return mapFoodRowToCatalog(saved);
}

export async function updateCustomFood(
  user: User,
  existing: CatalogFoodItem,
  patch: UpdateCustomFoodPatch,
  client?: SupabaseClient | null,
): Promise<CatalogFoodItem> {
  const mergedP = patch.proteinPer100g ?? existing.proteinPer100g;
  const mergedC = patch.carbsPer100g ?? existing.carbsPer100g;
  const mergedF = patch.fatPer100g ?? existing.fatPer100g;
  if (mergedP + mergedC + mergedF > 105) {
    throw new Error("每 100g 蛋白质 + 碳水 + 脂肪之和不能超过 105g");
  }

  const validated = updateFoodPatchSchema.parse({
    id: existing.id,
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.kcalPer100g !== undefined ? { kcal_per_100g: round2(patch.kcalPer100g) } : {}),
    ...(patch.proteinPer100g !== undefined ? { protein_g_per_100g: round2(patch.proteinPer100g) } : {}),
    ...(patch.carbsPer100g !== undefined ? { carbs_g_per_100g: round2(patch.carbsPer100g) } : {}),
    ...(patch.fatPer100g !== undefined ? { fat_g_per_100g: round2(patch.fatPer100g) } : {}),
    ...(patch.weightBasis !== undefined ? { weight_basis: normalizeBasis(patch.weightBasis) } : {}),
  });

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    let updated: CatalogFoodItem | null = null;
    updateLocalDb(user.id, (prev) => ({
      ...prev,
      custom_foods: prev.custom_foods.map((row) => {
        if (row.id !== existing.id) return row;
        const nextRow: FoodRow = {
          ...row,
          ...(validated.name !== undefined ? { name: validated.name } : {}),
          ...(validated.kcal_per_100g !== undefined
            ? { kcal_per_100g: validated.kcal_per_100g, source_kcal_per_100g: validated.kcal_per_100g }
            : {}),
          ...(validated.protein_g_per_100g !== undefined ? { protein_g_per_100g: validated.protein_g_per_100g } : {}),
          ...(validated.carbs_g_per_100g !== undefined ? { carbs_g_per_100g: validated.carbs_g_per_100g } : {}),
          ...(validated.fat_g_per_100g !== undefined ? { fat_g_per_100g: validated.fat_g_per_100g } : {}),
          ...(validated.weight_basis !== undefined ? { weight_basis: validated.weight_basis } : {}),
          updated_at: new Date().toISOString(),
        };
        updated = mapFoodRowToCatalog(nextRow);
        return nextRow;
      }),
    }));
    return updated ?? existing;
  }

  const dbPatch: Record<string, unknown> = {};
  if (validated.name !== undefined) dbPatch.name = validated.name;
  if (validated.protein_g_per_100g !== undefined) dbPatch.protein_g_per_100g = validated.protein_g_per_100g;
  if (validated.carbs_g_per_100g !== undefined) dbPatch.carbs_g_per_100g = validated.carbs_g_per_100g;
  if (validated.fat_g_per_100g !== undefined) dbPatch.fat_g_per_100g = validated.fat_g_per_100g;
  if (validated.weight_basis !== undefined) dbPatch.weight_basis = validated.weight_basis;
  if (validated.kcal_per_100g !== undefined) {
    dbPatch.kcal_per_100g = validated.kcal_per_100g;
    dbPatch.source_kcal_per_100g = validated.kcal_per_100g;
  }

  const { data, error } = await supabase
    .from("foods")
    .update(dbPatch)
    .eq("id", existing.id)
    .eq("user_id", user.id)
    .eq("source", "custom")
    .select(FOOD_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  const saved = data as FoodRow;
  updateLocalDb(user.id, (prev) => ({
    ...prev,
    custom_foods: prev.custom_foods.map((item) => (item.id === saved.id ? saved : item)),
  }));
  return mapFoodRowToCatalog(saved);
}

export async function batchUpdateCustomFoods(
  user: User,
  updates: Array<{ existing: CatalogFoodItem; patch: UpdateCustomFoodPatch }>,
  client?: SupabaseClient | null,
): Promise<number> {
  if (updates.length === 0) return 0;

  const validatedUpdates = updates.map(({ existing, patch }) => {
    const mergedP = patch.proteinPer100g ?? existing.proteinPer100g;
    const mergedC = patch.carbsPer100g ?? existing.carbsPer100g;
    const mergedF = patch.fatPer100g ?? existing.fatPer100g;
    if (mergedP + mergedC + mergedF > 105) {
      throw new Error(`食物「${existing.name}」的 P+C+F 之和超过 105g`);
    }
    return updateFoodPatchSchema.parse({
      id: existing.id,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.kcalPer100g !== undefined ? { kcal_per_100g: round2(patch.kcalPer100g) } : {}),
      ...(patch.proteinPer100g !== undefined ? { protein_g_per_100g: round2(patch.proteinPer100g) } : {}),
      ...(patch.carbsPer100g !== undefined ? { carbs_g_per_100g: round2(patch.carbsPer100g) } : {}),
      ...(patch.fatPer100g !== undefined ? { fat_g_per_100g: round2(patch.fatPer100g) } : {}),
      ...(patch.weightBasis !== undefined ? { weight_basis: normalizeBasis(patch.weightBasis) } : {}),
    });
  });

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    for (const { existing, patch } of updates) {
      await updateCustomFood(user, existing, patch, null);
    }
    return updates.length;
  }

  const { data, error } = await supabase.rpc("batch_update_foods_v2", {
    p_updates: validatedUpdates,
  });

  if (error) {
    throw error;
  }

  const count = Number((data as Record<string, unknown> | null)?.updatedCount ?? validatedUpdates.length);
  return Number.isFinite(count) ? count : validatedUpdates.length;
}

export async function archiveCustomFood(
  user: User,
  foodId: string,
  client?: SupabaseClient | null,
): Promise<void> {
  const now = new Date().toISOString();
  updateLocalDb(user.id, (prev) => ({
    ...prev,
    custom_foods: prev.custom_foods.filter((item) => item.id !== foodId),
  }));

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    return;
  }

  if (!isUuid(foodId)) {
    throw new Error("无效的食物 ID");
  }

  const { error } = await supabase.rpc("archive_food_v1", { p_food_id: foodId });
  if (error) {
    throw error;
  }
  void now;
}

export async function mergeDuplicateFood(
  user: User,
  sourceFoodId: string,
  targetFoodId: string,
  slugToId?: Map<string, string>,
  client?: SupabaseClient | null,
): Promise<void> {
  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    updateLocalDb(user.id, (prev) => ({
      ...prev,
      custom_foods: prev.custom_foods.filter((item) => item.id !== sourceFoodId),
    }));
    return;
  }

  const resolvedTargetId = isUuid(targetFoodId) ? targetFoodId : slugToId?.get(targetFoodId);
  if (isUuid(sourceFoodId) && resolvedTargetId && isUuid(resolvedTargetId)) {
    const { error } = await supabase.rpc("merge_foods_v2", {
      p_source_food_id: sourceFoodId,
      p_target_food_id: resolvedTargetId,
    });
    if (error) {
      throw error;
    }
  } else {
    const { error } = await supabase.rpc("merge_user_foods_v1", {
      p_source_food_id: sourceFoodId,
      p_target_food_id: targetFoodId,
    });
    if (error) {
      throw error;
    }
  }

  updateLocalDb(user.id, (prev) => ({
    ...prev,
    custom_foods: prev.custom_foods.filter((item) => item.id !== sourceFoodId),
  }));
}

export async function listMealPresets(
  user: User,
  client?: SupabaseClient | null,
): Promise<MealPresetRow[]> {
  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    return readLocalDb(user.id).meal_presets.filter((p) => p.archived_at == null);
  }

  const { data, error } = await supabase
    .from("meal_presets")
    .select(MEAL_PRESET_COLUMNS)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  const rows = (data ?? []) as MealPresetRow[];
  updateLocalDb(user.id, (prev) => ({ ...prev, meal_presets: rows }));
  return rows;
}

export async function upsertMealPreset(
  user: User,
  input: {
    id?: string;
    name: string;
    meal_slot: "breakfast" | "lunch" | "snack" | "dinner" | "day";
    items: MealPresetRow["items"];
  },
  client?: SupabaseClient | null,
): Promise<MealPresetRow> {
  const validated = mealPresetInputSchema.parse(input);
  const now = new Date().toISOString();
  const supabase = client === undefined ? getSupabaseClient() : client;

  if (isLocalPreviewUser(user) || !supabase) {
    const saved: MealPresetRow = {
      id: validated.id ?? `local-mp-${Date.now()}`,
      user_id: user.id,
      slug: null,
      source: "custom",
      name: validated.name,
      meal_slot: validated.meal_slot,
      items: validated.items,
      archived_at: null,
      created_at: now,
      updated_at: now,
    };
    updateLocalDb(user.id, (prev) => ({
      ...prev,
      meal_presets: [saved, ...prev.meal_presets.filter((p) => p.id !== saved.id)],
    }));
    return saved;
  }

  const payload = {
    ...(validated.id ? { id: validated.id } : {}),
    user_id: user.id,
    source: "custom" as const,
    name: validated.name,
    meal_slot: validated.meal_slot,
    items: validated.items,
  };

  const { data, error } = await supabase
    .from("meal_presets")
    .upsert(payload, { onConflict: "id" })
    .select(MEAL_PRESET_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  const saved = data as MealPresetRow;
  updateLocalDb(user.id, (prev) => ({
    ...prev,
    meal_presets: [saved, ...prev.meal_presets.filter((p) => p.id !== saved.id)],
  }));
  return saved;
}

export async function archiveMealPreset(
  user: User,
  presetId: string,
  client?: SupabaseClient | null,
): Promise<void> {
  updateLocalDb(user.id, (prev) => ({
    ...prev,
    meal_presets: prev.meal_presets.filter((p) => p.id !== presetId),
  }));

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    return;
  }

  const { error } = await supabase
    .from("meal_presets")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", presetId)
    .eq("user_id", user.id)
    .eq("source", "custom");

  if (error) {
    throw error;
  }
}
