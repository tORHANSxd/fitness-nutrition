import type {
  BodyMetricRow,
  DailyLogItemRow,
  DailyLogMealSection,
  DailyLogRow,
  FoodRow,
  UserProfileRow,
} from "@/db/schema";
import type { CatalogFoodItem } from "@/domain/globalFoods";
import {
  createDefaultMealSections,
  type CustomMealItem,
  type DailyMealRecord,
  type DailyMealSection,
  type MealFoodItem,
} from "@/domain/meals";
import {
  DEFAULT_CYCLE_PATTERN,
  DEFAULT_METABOLISM_PROFILE,
  type DayType,
  type MetabolismProfile,
} from "@/domain/metabolism";
import type { BodyLog } from "@/lib/bodyLogs";
import { defaultPreferences, type AppPreferences } from "@/lib/preferences";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function nullableNum(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

export function mapFoodRowToCatalog(row: FoodRow): CatalogFoodItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    kcalPer100g: num(row.kcal_per_100g),
    proteinPer100g: num(row.protein_g_per_100g),
    carbsPer100g: num(row.carbs_g_per_100g),
    fatPer100g: num(row.fat_g_per_100g),
    fiberPer100g: nullableNum(row.fiber_g_per_100g),
    sourceKcalPer100g: nullableNum(row.source_kcal_per_100g),
    sourceCarbsPer100g: nullableNum(row.source_carbs_g_per_100g),
    carbohydrateBasis: row.carbohydrate_basis ?? null,
    effectiveEnergyBasis: row.effective_energy_basis ?? null,
    sourceEnergyMethod: row.source_energy_method ?? null,
    sourceQuality: row.source_quality ?? null,
    weightBasis: row.weight_basis,
    cookedRawRatio: nullableNum(row.cooked_raw_ratio),
    servingDescription: row.serving_description ?? null,
    archivedAt: row.archived_at ?? null,
    baseFoodId: row.slug ?? null,
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    source: row.source === "system" ? "public" : "user",
  };
}

export function mapUserProfileToMetabolism(row: UserProfileRow): MetabolismProfile {
  const rawPattern = Array.isArray(row.cycle_pattern) ? row.cycle_pattern : [];
  const pattern: DayType[] =
    rawPattern.length === 8
      ? rawPattern.map((d) => (d === "rest" ? "rest" : "training"))
      : [...DEFAULT_CYCLE_PATTERN];

  return {
    birthDate: row.birth_date || DEFAULT_METABOLISM_PROFILE.birthDate,
    sex: row.sex === "female" ? "female" : "male",
    heightCm: num(row.height_cm, DEFAULT_METABOLISM_PROFILE.heightCm),
    weightKg: num(row.baseline_weight_kg, DEFAULT_METABOLISM_PROFILE.weightKg),
    bodyFatPct: num(row.baseline_bf_pct, DEFAULT_METABOLISM_PROFILE.bodyFatPct),
    biaMaleBiasCorrection: num(row.bia_offset_pct, 0) > 0,
    activityBaseline: row.activity_baseline ?? DEFAULT_METABOLISM_PROFILE.activityBaseline,
    cycle: {
      lengthDays: 8,
      anchorDate: row.cycle_anchor_on || DEFAULT_METABOLISM_PROFILE.cycle.anchorDate,
      pattern,
      trainingDay: {
        resistanceSets: num(row.train_resistance_sets, DEFAULT_METABOLISM_PROFILE.cycle.trainingDay.resistanceSets),
        inclinePct: num(row.train_incline_pct, DEFAULT_METABOLISM_PROFILE.cycle.trainingDay.inclinePct),
        speedKmh: num(row.train_speed_kmh, DEFAULT_METABOLISM_PROFILE.cycle.trainingDay.speedKmh),
        cardioMinutes: num(row.train_cardio_min, DEFAULT_METABOLISM_PROFILE.cycle.trainingDay.cardioMinutes),
      },
      restDay: {
        inclinePct: num(row.rest_incline_pct, DEFAULT_METABOLISM_PROFILE.cycle.restDay.inclinePct),
        speedKmh: num(row.rest_speed_kmh, DEFAULT_METABOLISM_PROFILE.cycle.restDay.speedKmh),
        cardioMinutes: num(row.rest_cardio_min, DEFAULT_METABOLISM_PROFILE.cycle.restDay.cardioMinutes),
      },
    },
    calibrationDeltaKcal: num(row.calibration_delta_kcal, 0),
    planStartDate: row.plan_started_on || DEFAULT_METABOLISM_PROFILE.planStartDate,
    lastCalibratedAt: row.last_calibrated_on ?? null,
    lastBodyFatUpdatedAt: row.last_bf_updated_on ?? null,
  };
}

export function mapMetabolismToUserProfileFields(profile: MetabolismProfile) {
  const cyclePattern = (profile.cycle.pattern.length === 8 ? profile.cycle.pattern : DEFAULT_CYCLE_PATTERN).map(
    (d): "train" | "rest" => (d === "rest" ? "rest" : "train"),
  );
  const trainDaysPerCycle = cyclePattern.filter((d) => d === "train").length;
  return {
    birth_date: profile.birthDate,
    height_cm: profile.heightCm,
    sex: profile.sex,
    bia_offset_pct: profile.biaMaleBiasCorrection && profile.sex === "male" ? 1.7 : 0,
    cycle_days: 8,
    train_days_per_cycle: trainDaysPerCycle,
    activity_baseline: profile.activityBaseline,
    cycle_anchor_on: profile.cycle.anchorDate,
    cycle_pattern: cyclePattern,
    train_resistance_sets: Math.round(profile.cycle.trainingDay.resistanceSets),
    train_incline_pct: profile.cycle.trainingDay.inclinePct,
    train_speed_kmh: profile.cycle.trainingDay.speedKmh,
    train_cardio_min: Math.round(profile.cycle.trainingDay.cardioMinutes),
    rest_incline_pct: profile.cycle.restDay.inclinePct,
    rest_speed_kmh: profile.cycle.restDay.speedKmh,
    rest_cardio_min: Math.round(profile.cycle.restDay.cardioMinutes),
    calibration_delta_kcal: Math.round(profile.calibrationDeltaKcal),
    plan_started_on: profile.planStartDate,
    last_calibrated_on: profile.lastCalibratedAt,
    baseline_weight_kg: profile.weightKg,
    baseline_bf_pct: profile.bodyFatPct,
    last_bf_updated_on: profile.lastBodyFatUpdatedAt,
  };
}

export function mapUserProfileToPreferences(
  row: Partial<UserProfileRow>,
  fallback?: AppPreferences,
): AppPreferences {
  const base = fallback ?? defaultPreferences({ language: "zh-CN", timeZone: "Asia/Shanghai" });
  return {
    locale: row.locale === "en" || row.locale === "zh-CN" ? row.locale : base.locale,
    timeZone: row.time_zone || base.timeZone,
    timeZoneMode: row.time_zone_mode === "fixed" ? "fixed" : row.time_zone_mode === "auto" ? "auto" : base.timeZoneMode,
    weekStartsOn:
      typeof row.week_starts_on === "number" && row.week_starts_on >= 0 && row.week_starts_on <= 6
        ? (row.week_starts_on as AppPreferences["weekStartsOn"])
        : base.weekStartsOn,
    unitSystem: row.unit_system === "imperial" ? "imperial" : "metric",
    energyUnit: row.energy_unit === "kj" ? "kj" : "kcal",
    hourCycle: row.hour_cycle === "h12" ? "h12" : "h23",
    theme: row.theme === "light" || row.theme === "dark" ? row.theme : "system",
    reduceMotion: typeof row.reduce_motion === "boolean" ? row.reduce_motion : null,
    heatmapPalette: row.heatmap_palette === "green-positive" ? "green-positive" : "red-positive",
  };
}

export function mapBodyMetricRowToBodyLog(row: BodyMetricRow): BodyLog {
  return {
    logDate: row.recorded_on,
    weightKg: nullableNum(row.fasted_weight_kg),
    morningWeightConfirmed: Boolean(row.morning_weight_confirmed),
    bodyFatPct: nullableNum(row.inbody_bf_pct),
    waistCm: nullableNum(row.waist_cm),
    chestCm: nullableNum(row.chest_cm),
    hipCm: nullableNum(row.hip_cm),
    shoulderCm: nullableNum(row.shoulder_cm),
    upperArmCm: nullableNum(row.upper_arm_cm),
    thighCm: nullableNum(row.thigh_cm),
    calfCm: nullableNum(row.calf_cm),
  };
}

export function mapDailyLogRowToMealRecord(row: DailyLogRow): DailyMealRecord {
  const defaultSections = createDefaultMealSections();
  const rawSections: DailyLogMealSection[] =
    Array.isArray(row.meal_sections) && row.meal_sections.length > 0
      ? row.meal_sections
      : defaultSections.map((s) => ({
          id: s.id,
          name: s.name,
          ratio: s.ratio,
          eating_out_multiplier: s.eatingOutMultiplier,
          hidden_oil_15g: s.hiddenOil15g,
        }));

  const sections: DailyMealSection[] = rawSections.map((sec) => ({
    id: sec.id,
    name: sec.name,
    ratio: num(sec.ratio, 0.25),
    eatingOutMultiplier: Boolean(sec.eating_out_multiplier),
    hiddenOil15g: Boolean(sec.hidden_oil_15g),
    items: [],
  }));

  const sectionMap = new Map(sections.map((s) => [s.id, s]));
  const customItems: CustomMealItem[] = [];

  const sortedItems = [...(row.daily_log_items ?? [])].sort((a, b) =>
    a.meal_slot !== b.meal_slot ? a.meal_slot.localeCompare(b.meal_slot) : a.sort_order - b.sort_order,
  );

  for (const item of sortedItems) {
    if (item.is_ad_hoc && item.meal_slot === "custom") {
      customItems.push({
        id: item.id,
        name: item.food_name_snapshot,
        kcal: Math.round(num(item.snapshot_kcal)),
        proteinG: Math.round(num(item.snapshot_protein_g)),
        carbsG: Math.round(num(item.snapshot_carbs_g)),
        fatG: Math.round(num(item.snapshot_fat_g)),
        eatingOutMultiplier: num(item.dine_out_multiplier, 1) > 1.01,
        hiddenOil15g: num(item.hidden_oil_g, 0) > 0,
      });
      continue;
    }

    if (item.is_ad_hoc && num(item.snapshot_kcal_per_100g) === 0 && num(item.snapshot_kcal) > 0) {
      customItems.push({
        id: item.id,
        name: item.food_name_snapshot,
        kcal: Math.round(num(item.snapshot_kcal)),
        proteinG: Math.round(num(item.snapshot_protein_g)),
        carbsG: Math.round(num(item.snapshot_carbs_g)),
        fatG: Math.round(num(item.snapshot_fat_g)),
        eatingOutMultiplier: false,
        hiddenOil15g: false,
      });
      continue;
    }

    let targetSection = sectionMap.get(item.meal_slot);
    if (!targetSection) {
      targetSection = sections[0];
    }
    const mealItem: MealFoodItem = {
      id: item.id,
      foodId: item.food_id ?? item.legacy_food_ref ?? item.id,
      name: item.food_name_snapshot,
      category: item.food_category_snapshot,
      weightBasis: item.weight_basis_snapshot,
      grams: num(item.weight_g),
      locked: Boolean(item.locked),
      minGrams: nullableNum(item.min_weight_g),
      maxGrams: nullableNum(item.max_weight_g),
      kcalPer100g: num(item.snapshot_kcal_per_100g),
      proteinPer100g: num(item.snapshot_protein_g_per_100g),
      carbsPer100g: num(item.snapshot_carbs_g_per_100g),
      fatPer100g: num(item.snapshot_fat_g_per_100g),
    };
    targetSection.items.push(mealItem);
  }

  return {
    date: row.recorded_on,
    dayTypeOverride: row.day_type_overridden ? (row.day_type === "rest" ? "rest" : "training") : null,
    meals: sections,
    customItems,
  };
}

export function mapMealRecordToUpsertPayload(input: {
  record: DailyMealRecord;
  resolvedDayType: DayType;
  resistanceSets: number;
  cardioMinutes: number;
  foodIdBySlug?: Map<string, string>;
  completed?: boolean;
}) {
  const { record, resolvedDayType, resistanceSets, cardioMinutes, foodIdBySlug, completed = false } = input;
  const activeDayType = record.dayTypeOverride ?? resolvedDayType;

  const meal_sections = record.meals.map((section) => ({
    id: section.id,
    name: section.name,
    ratio: Number(section.ratio),
    eating_out_multiplier: Boolean(section.eatingOutMultiplier),
    hidden_oil_15g: Boolean(section.hiddenOil15g),
  }));

  const items: Array<{
    id?: string;
    meal_slot: string;
    sort_order: number;
    food_id: string | null;
    is_ad_hoc: boolean;
    legacy_food_ref: string | null;
    food_name_snapshot: string;
    food_category_snapshot: string;
    weight_basis_snapshot: "raw" | "cooked" | "ready_to_eat";
    weight_g: number;
    locked: boolean;
    min_weight_g: number | null;
    max_weight_g: number | null;
    dine_out_multiplier: number;
    hidden_oil_g: number;
    snapshot_kcal: number;
    snapshot_protein_g: number;
    snapshot_carbs_g: number;
    snapshot_fat_g: number;
    snapshot_kcal_per_100g: number;
    snapshot_protein_g_per_100g: number;
    snapshot_carbs_g_per_100g: number;
    snapshot_fat_g_per_100g: number;
  }> = [];

  for (const section of record.meals) {
    section.items.forEach((item, index) => {
      const resolvedFoodId = isUuid(item.foodId)
        ? item.foodId
        : (foodIdBySlug?.get(item.foodId) ?? null);
      const weightG = Math.max(0, num(item.grams, 0));
      const factor = weightG / 100;
      const kcal100 = Math.min(950, Math.max(0, num(item.kcalPer100g, 0)));
      const p100 = Math.min(105, Math.max(0, num(item.proteinPer100g, 0)));
      const c100 = Math.min(105, Math.max(0, num(item.carbsPer100g, 0)));
      const f100 = Math.min(105, Math.max(0, num(item.fatPer100g, 0)));
      const basis =
        item.weightBasis === "cooked" || item.weightBasis === "ready_to_eat" ? item.weightBasis : "raw";

      items.push({
        ...(isUuid(item.id) ? { id: item.id } : {}),
        meal_slot: section.id,
        sort_order: index,
        food_id: resolvedFoodId,
        is_ad_hoc: resolvedFoodId === null,
        legacy_food_ref: resolvedFoodId === null ? item.foodId : null,
        food_name_snapshot: item.name.trim() || "未命名食物",
        food_category_snapshot: item.category || "其他",
        weight_basis_snapshot: basis,
        weight_g: weightG,
        locked: Boolean(item.locked),
        min_weight_g:
          item.minGrams != null && Number.isFinite(item.minGrams) && item.minGrams >= 0
            ? round4(item.minGrams)
            : null,
        max_weight_g:
          item.maxGrams != null && Number.isFinite(item.maxGrams) && item.maxGrams >= 0
            ? round4(item.maxGrams)
            : null,
        dine_out_multiplier: 1.0,
        hidden_oil_g: 0,
        snapshot_kcal: round4(kcal100 * factor),
        snapshot_protein_g: round4(p100 * factor),
        snapshot_carbs_g: round4(c100 * factor),
        snapshot_fat_g: round4(f100 * factor),
        snapshot_kcal_per_100g: kcal100,
        snapshot_protein_g_per_100g: p100,
        snapshot_carbs_g_per_100g: c100,
        snapshot_fat_g_per_100g: f100,
      });
    });
  }

  record.customItems.forEach((custom, index) => {
    items.push({
      ...(isUuid(custom.id) ? { id: custom.id } : {}),
      meal_slot: "custom",
      sort_order: index,
      food_id: null,
      is_ad_hoc: true,
      legacy_food_ref: null,
      food_name_snapshot: custom.name.trim() || "自由补录",
      food_category_snapshot: "其他",
      weight_basis_snapshot: "ready_to_eat",
      weight_g: 100,
      locked: true,
      min_weight_g: null,
      max_weight_g: null,
      dine_out_multiplier: custom.eatingOutMultiplier ? 1.18 : 1.0,
      hidden_oil_g: custom.hiddenOil15g ? 15 : 0,
      snapshot_kcal: Math.max(0, num(custom.kcal, 0)),
      snapshot_protein_g: Math.max(0, num(custom.proteinG, 0)),
      snapshot_carbs_g: Math.max(0, num(custom.carbsG, 0)),
      snapshot_fat_g: Math.max(0, num(custom.fatG, 0)),
      snapshot_kcal_per_100g: 0,
      snapshot_protein_g_per_100g: 0,
      snapshot_carbs_g_per_100g: 0,
      snapshot_fat_g_per_100g: 0,
    });
  });

  return {
    recorded_on: record.date,
    day_type: (activeDayType === "rest" ? "rest" : "train") as "train" | "rest",
    day_type_overridden: record.dayTypeOverride != null,
    resistance_sets: activeDayType === "training" ? Math.max(0, Math.round(resistanceSets)) : 0,
    cardio_min: Math.max(0, Math.round(cardioMinutes)),
    meal_sections,
    items,
    completed,
    notes: null as string | null,
  };
}
