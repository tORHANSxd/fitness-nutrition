"use client";

import {
  createDefaultDailyMealRecord,
  type DailyMealRecord,
  type DailyMealSection,
  type MealFoodItem,
} from "@/domain/meals";
import { DEFAULT_METABOLISM_PROFILE, normalizeMetabolismProfile, type MetabolismProfile } from "@/domain/metabolism";

export interface EngineStateV1 {
  version: 1;
  profile: MetabolismProfile;
  dailyRecords: Record<string, DailyMealRecord>;
}

const MAX_STORED_DAYS = 90;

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
    const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback);

    items.push({
      id: item.id,
      foodId: item.foodId,
      name: item.name,
      category,
      weightBasis: typeof item.weightBasis === "string" ? item.weightBasis : "raw",
      cookedRawRatio:
        typeof item.cookedRawRatio === "number" && Number.isFinite(item.cookedRawRatio) && item.cookedRawRatio > 0
          ? item.cookedRawRatio
          : null,
      grams: num(item.grams, 0),
      locked: Boolean(item.locked),
      minGrams: typeof item.minGrams === "number" && Number.isFinite(item.minGrams) && item.minGrams >= 0 ? item.minGrams : null,
      maxGrams: typeof item.maxGrams === "number" && Number.isFinite(item.maxGrams) && item.maxGrams >= 0 ? item.maxGrams : null,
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
