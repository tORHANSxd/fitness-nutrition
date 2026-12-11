"use client";

import type { User } from "@supabase/supabase-js";
import {
  createDefaultDailyMealRecord,
  getCategoryGramBounds,
  type DailyMealRecord,
  type DailyMealSection,
  type MealFoodItem,
} from "@/domain/meals";
import { DEFAULT_METABOLISM_PROFILE, normalizeMetabolismProfile, type MetabolismProfile } from "@/domain/metabolism";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

export interface EngineStateV1 {
  version: 1;
  profile: MetabolismProfile;
  dailyRecords: Record<string, DailyMealRecord>;
}

const MAX_STORED_DAYS = 90;

function localKey(userId: string): string {
  return `fn-engine-state-v1:${userId}`;
}

export function createDefaultEngineState(): EngineStateV1 {
  return {
    version: 1,
    profile: normalizeMetabolismProfile(DEFAULT_METABOLISM_PROFILE),
    dailyRecords: {},
  };
}

function normalizeMealItems(rawItems: unknown): MealFoodItem[] {
  if (!Array.isArray(rawItems)) return [];
  const items: MealFoodItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Partial<MealFoodItem>;
    if (typeof item.id !== "string" || typeof item.foodId !== "string" || typeof item.name !== "string") {
      continue;
    }
    const category = typeof item.category === "string" && item.category ? item.category : "其他";
    const bounds = getCategoryGramBounds(category);
    const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback);

    items.push({
      id: item.id,
      foodId: item.foodId,
      name: item.name,
      category,
      weightBasis: typeof item.weightBasis === "string" ? item.weightBasis : "raw",
      grams: num(item.grams, 0),
      locked: Boolean(item.locked),
      minGrams: typeof item.minGrams === "number" && Number.isFinite(item.minGrams) && item.minGrams >= 0 ? item.minGrams : bounds.minGrams,
      maxGrams: typeof item.maxGrams === "number" && Number.isFinite(item.maxGrams) && item.maxGrams > 0 ? item.maxGrams : bounds.maxGrams,
      kcalPer100g: num(item.kcalPer100g, 0),
      proteinPer100g: num(item.proteinPer100g, 0),
      carbsPer100g: num(item.carbsPer100g, 0),
      fatPer100g: num(item.fatPer100g, 0),
    });
  }
  return items;
}

function normalizeMealSections(rawMeals: unknown, fallback: DailyMealSection[]): DailyMealSection[] {
  if (!Array.isArray(rawMeals) || rawMeals.length === 0) {
    return fallback;
  }
  const sections: DailyMealSection[] = [];
  for (const raw of rawMeals) {
    if (!raw || typeof raw !== "object") continue;
    const sec = raw as Partial<DailyMealSection>;
    if (typeof sec.id !== "string" || typeof sec.name !== "string") continue;
    sections.push({
      id: sec.id,
      name: sec.name,
      ratio: typeof sec.ratio === "number" && Number.isFinite(sec.ratio) && sec.ratio > 0 ? sec.ratio : 0.25,
      eatingOutMultiplier: Boolean(sec.eatingOutMultiplier),
      hiddenOil15g: Boolean(sec.hiddenOil15g),
      items: normalizeMealItems(sec.items),
    });
  }
  return sections.length > 0 ? sections : fallback;
}

function normalizeDailyRecords(raw: unknown): Record<string, DailyMealRecord> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, MAX_STORED_DAYS);

  const normalized: Record<string, DailyMealRecord> = {};
  for (const [date, value] of entries) {
    const base = createDefaultDailyMealRecord(date);
    if (!value || typeof value !== "object") {
      normalized[date] = base;
      continue;
    }
    const candidate = value as Partial<DailyMealRecord>;
    normalized[date] = {
      date,
      dayTypeOverride: candidate.dayTypeOverride === "training" || candidate.dayTypeOverride === "rest" ? candidate.dayTypeOverride : null,
      meals: normalizeMealSections(candidate.meals, base.meals),
      customItems: Array.isArray(candidate.customItems)
        ? candidate.customItems.filter((item) => item && typeof item.id === "string" && typeof item.name === "string")
        : [],
    };
  }
  return normalized;
}

export function normalizeEngineState(raw: unknown): EngineStateV1 {
  if (!raw || typeof raw !== "object") {
    return createDefaultEngineState();
  }
  const source = raw as Partial<EngineStateV1>;
  return {
    version: 1,
    profile: normalizeMetabolismProfile(source.profile),
    dailyRecords: normalizeDailyRecords(source.dailyRecords),
  };
}

function readLocalEngineState(userId: string): EngineStateV1 | null {
  try {
    const raw = window.localStorage.getItem(localKey(userId));
    if (!raw) return null;
    return normalizeEngineState(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalEngineState(userId: string, state: EngineStateV1): void {
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadEngineState(user: User): Promise<EngineStateV1> {
  const localCached = readLocalEngineState(user.id);
  if (isLocalPreviewUser(user)) {
    return localCached ?? createDefaultEngineState();
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return localCached ?? createDefaultEngineState();
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  const prefs = (data?.preferences ?? {}) as Record<string, unknown>;
  const remoteState = prefs.metabolismEngineV1 ? normalizeEngineState(prefs.metabolismEngineV1) : (localCached ?? createDefaultEngineState());
  writeLocalEngineState(user.id, remoteState);
  return remoteState;
}

export async function saveEngineState(state: EngineStateV1, user: User): Promise<EngineStateV1> {
  const normalized = normalizeEngineState(state);
  writeLocalEngineState(user.id, normalized);

  if (isLocalPreviewUser(user)) {
    return normalized;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return normalized;
  }

  const { data: existing, error: readError } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", user.id)
    .maybeSingle();

  if (readError) {
    throw readError;
  }

  const nextPreferences = {
    ...((existing?.preferences as Record<string, unknown>) ?? {}),
    metabolismEngineV1: normalized,
  };

  const { error: upsertError } = await supabase
    .from("profiles")
    .upsert({ id: user.id, preferences: nextPreferences }, { onConflict: "id" });

  if (upsertError) {
    throw upsertError;
  }

  return normalized;
}
