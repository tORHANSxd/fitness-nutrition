"use client";

import type { User } from "@supabase/supabase-js";
import type { CatalogFoodItem, FoodCategory, FoodWeightBasis } from "@/domain/globalFoods";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

const FOOD_COLUMNS =
  "id,user_id,name,category,kcal_per_100g,protein_per_100g,carbs_per_100g,fat_per_100g,fiber_per_100g,source_kcal_per_100g,source_carbs_per_100g,carbohydrate_basis,effective_energy_basis,source_energy_method,source_quality,weight_basis,cooked_raw_ratio,serving_description,archived_at,created_at";
const OVERRIDE_COLUMNS =
  "id,user_id,base_food_id,name,category,kcal_per_100g,protein_per_100g,carbs_per_100g,fat_per_100g,fiber_per_100g,source_kcal_per_100g,source_carbs_per_100g,carbohydrate_basis,effective_energy_basis,source_energy_method,source_quality,weight_basis,cooked_raw_ratio";

function localFoodsKey(userId: string): string {
  return `fn-user-foods-v1:${userId}`;
}

function localDismissedKey(userId: string): string {
  return `fn-food-audit-dismissed-v1:${userId}`;
}

function toNum(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableNum(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapFoodRow(row: Record<string, unknown>, source: "user" | "override"): CatalogFoodItem {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    category: String(row.category ?? "其他"),
    kcalPer100g: toNum(row.kcal_per_100g),
    proteinPer100g: toNum(row.protein_per_100g),
    carbsPer100g: toNum(row.carbs_per_100g),
    fatPer100g: toNum(row.fat_per_100g),
    fiberPer100g: toNullableNum(row.fiber_per_100g),
    sourceKcalPer100g: toNullableNum(row.source_kcal_per_100g),
    sourceCarbsPer100g: toNullableNum(row.source_carbs_per_100g),
    carbohydrateBasis: typeof row.carbohydrate_basis === "string" ? row.carbohydrate_basis : null,
    effectiveEnergyBasis: typeof row.effective_energy_basis === "string" ? row.effective_energy_basis : null,
    sourceEnergyMethod: typeof row.source_energy_method === "string" ? row.source_energy_method : null,
    sourceQuality: typeof row.source_quality === "string" ? row.source_quality : null,
    weightBasis: String(row.weight_basis ?? "none"),
    cookedRawRatio: toNullableNum(row.cooked_raw_ratio),
    servingDescription: typeof row.serving_description === "string" ? row.serving_description : null,
    archivedAt: typeof row.archived_at === "string" ? row.archived_at : null,
    baseFoodId: typeof row.base_food_id === "string" ? row.base_food_id : null,
    source,
  };
}

function readLocalFoods(userId: string): CatalogFoodItem[] {
  try {
    const raw = window.localStorage.getItem(localFoodsKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CatalogFoodItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalFoods(userId: string, items: CatalogFoodItem[]): void {
  try {
    window.localStorage.setItem(localFoodsKey(userId), JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function loadDismissedAuditIds(userId: string): string[] {
  try {
    const raw = window.localStorage.getItem(localDismissedKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function saveDismissedAuditIds(userId: string, ids: string[]): void {
  try {
    window.localStorage.setItem(localDismissedKey(userId), JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadUserFoods(user: User): Promise<CatalogFoodItem[]> {
  if (isLocalPreviewUser(user)) {
    return readLocalFoods(user.id);
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return readLocalFoods(user.id);
  }

  const { data, error } = await supabase
    .from("foods")
    .select(FOOD_COLUMNS)
    .eq("user_id", user.id)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  const mapped = (data ?? []).map((row) => mapFoodRow(row as Record<string, unknown>, "user"));
  writeLocalFoods(user.id, mapped);
  return mapped;
}

export async function loadFoodOverrides(user: User): Promise<CatalogFoodItem[]> {
  if (isLocalPreviewUser(user)) {
    return [];
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return [];
  }

  const { data, error } = await supabase
    .from("food_overrides")
    .select(OVERRIDE_COLUMNS)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => mapFoodRow(row as Record<string, unknown>, "override"));
}

export interface CreateUserFoodInput {
  name: string;
  category: FoodCategory | string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number | null;
  weightBasis: FoodWeightBasis;
  servingDescription?: string | null;
}

export async function createUserFood(user: User, input: CreateUserFoodInput): Promise<CatalogFoodItem> {
  const cleanName = input.name.trim();
  const kcal = Math.round(input.kcalPer100g * 100) / 100;
  const protein = Math.round(input.proteinPer100g * 100) / 100;
  const carbs = Math.round(input.carbsPer100g * 100) / 100;
  const fat = Math.round(input.fatPer100g * 100) / 100;
  const fiber = input.fiberPer100g != null ? Math.round(input.fiberPer100g * 100) / 100 : null;

  if (isLocalPreviewUser(user) || !getSupabaseClient()) {
    const created: CatalogFoodItem = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      category: input.category,
      kcalPer100g: kcal,
      proteinPer100g: protein,
      carbsPer100g: carbs,
      fatPer100g: fat,
      fiberPer100g: fiber,
      sourceKcalPer100g: kcal,
      sourceCarbsPer100g: carbs,
      carbohydrateBasis: "available_excluding_fiber",
      effectiveEnergyBasis: "label",
      sourceEnergyMethod: "product_label",
      sourceQuality: "verified_label",
      weightBasis: input.weightBasis,
      cookedRawRatio: null,
      servingDescription: input.servingDescription ?? null,
      source: "user",
    };
    const next = [created, ...readLocalFoods(user.id)];
    writeLocalFoods(user.id, next);
    return created;
  }

  const supabase = getSupabaseClient()!;
  const { data, error } = await supabase
    .from("foods")
    .insert({
      user_id: user.id,
      name: cleanName,
      category: input.category,
      kcal_per_100g: kcal,
      protein_per_100g: protein,
      carbs_per_100g: carbs,
      fat_per_100g: fat,
      fiber_per_100g: fiber,
      source_kcal_per_100g: kcal,
      source_carbs_per_100g: carbs,
      carbohydrate_basis: "available_excluding_fiber",
      effective_energy_basis: "label",
      source_energy_method: "product_label",
      source_quality: "verified_label",
      weight_basis: input.weightBasis,
      cooked_raw_ratio: null,
      serving_description: input.servingDescription ?? null,
      portion_policy: "food",
      source: "user",
    })
    .select(FOOD_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  const mapped = mapFoodRow(data as Record<string, unknown>, "user");
  writeLocalFoods(user.id, [mapped, ...readLocalFoods(user.id).filter((i) => i.id !== mapped.id)]);
  return mapped;
}

export interface UpdateFoodPatch {
  name?: string;
  kcalPer100g?: number;
  proteinPer100g?: number;
  carbsPer100g?: number;
  fatPer100g?: number;
  weightBasis?: FoodWeightBasis;
}

export async function updateUserFood(
  user: User,
  existing: CatalogFoodItem,
  patch: UpdateFoodPatch,
): Promise<CatalogFoodItem> {
  const updatedLocal: CatalogFoodItem = {
    ...existing,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.kcalPer100g !== undefined ? { kcalPer100g: patch.kcalPer100g, sourceKcalPer100g: patch.kcalPer100g } : {}),
    ...(patch.proteinPer100g !== undefined ? { proteinPer100g: patch.proteinPer100g } : {}),
    ...(patch.carbsPer100g !== undefined ? { carbsPer100g: patch.carbsPer100g } : {}),
    ...(patch.fatPer100g !== undefined ? { fatPer100g: patch.fatPer100g } : {}),
    ...(patch.weightBasis !== undefined ? { weightBasis: patch.weightBasis } : {}),
  };

  if (isLocalPreviewUser(user) || !getSupabaseClient()) {
    const next = readLocalFoods(user.id).map((item) => (item.id === existing.id ? updatedLocal : item));
    writeLocalFoods(user.id, next);
    return updatedLocal;
  }

  const supabase = getSupabaseClient()!;
  const dbPatch: Record<string, unknown> = {};
  if (patch.name !== undefined) dbPatch.name = patch.name;
  if (patch.proteinPer100g !== undefined) dbPatch.protein_per_100g = patch.proteinPer100g;
  if (patch.carbsPer100g !== undefined) dbPatch.carbs_per_100g = patch.carbsPer100g;
  if (patch.fatPer100g !== undefined) dbPatch.fat_per_100g = patch.fatPer100g;
  if (patch.weightBasis !== undefined) dbPatch.weight_basis = patch.weightBasis;
  if (patch.kcalPer100g !== undefined) {
    dbPatch.kcal_per_100g = patch.kcalPer100g;
    // Satisfy foods_source_energy_check: when effective_energy_basis = 'label', source_kcal_per_100g must equal kcal_per_100g
    dbPatch.source_kcal_per_100g = patch.kcalPer100g;
  }

  let data: unknown;
  let error: unknown;
  if (existing.source === "override") {
    const res = await supabase
      .from("food_overrides")
      .update(dbPatch)
      .eq("id", existing.id)
      .eq("user_id", user.id)
      .select(OVERRIDE_COLUMNS)
      .single();
    data = res.data;
    error = res.error;
  } else {
    const res = await supabase
      .from("foods")
      .update(dbPatch)
      .eq("id", existing.id)
      .eq("user_id", user.id)
      .select(FOOD_COLUMNS)
      .single();
    data = res.data;
    error = res.error;
  }

  if (error) {
    throw error;
  }

  const mapped = mapFoodRow(data as Record<string, unknown>, existing.source === "override" ? "override" : "user");
  if (existing.source !== "override") {
    writeLocalFoods(
      user.id,
      readLocalFoods(user.id).map((item) => (item.id === mapped.id ? mapped : item)),
    );
  }
  return mapped;
}

export async function mergeUserFoodDuplicate(
  user: User,
  sourceFoodId: string,
  targetFoodId: string,
): Promise<void> {
  if (isLocalPreviewUser(user) || !getSupabaseClient()) {
    const next = readLocalFoods(user.id).filter((item) => item.id !== sourceFoodId);
    writeLocalFoods(user.id, next);
    return;
  }

  const supabase = getSupabaseClient()!;
  const { error } = await supabase.rpc("merge_user_foods_v1", {
    p_source_food_id: sourceFoodId,
    p_target_food_id: targetFoodId,
  });

  if (error) {
    throw error;
  }

  writeLocalFoods(
    user.id,
    readLocalFoods(user.id).filter((item) => item.id !== sourceFoodId),
  );
}
