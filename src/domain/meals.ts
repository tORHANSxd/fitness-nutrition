import type { CatalogFoodItem } from "./globalFoods";
import type { DayType } from "./metabolism";

export interface MealModifier {
  eatingOutMultiplier: boolean;
  hiddenOil15g: boolean;
}

export interface MealFoodItem {
  id: string;
  foodId: string;
  name: string;
  category: string;
  weightBasis: string;
  grams: number;
  locked: boolean;
  minGrams?: number;
  maxGrams?: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

export interface DailyMealSection {
  id: string;
  name: string;
  ratio: number;
  eatingOutMultiplier: boolean;
  hiddenOil15g: boolean;
  items: MealFoodItem[];
}

export interface CustomMealItem {
  id: string;
  name: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  eatingOutMultiplier?: boolean;
  hiddenOil15g?: boolean;
}

export interface DailyMealRecord {
  date: string;
  dayTypeOverride?: DayType | null;
  meals: DailyMealSection[];
  customItems: CustomMealItem[];
}

export interface MacroTotals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface SolveMealGramsResult {
  meals: DailyMealSection[];
  totals: MacroTotals;
  delta: MacroTotals;
  solvedCount: number;
  lockedCount: number;
}

export function createDefaultMealSections(): DailyMealSection[] {
  return [
    { id: "breakfast", name: "早餐", ratio: 0.25, eatingOutMultiplier: false, hiddenOil15g: false, items: [] },
    { id: "lunch", name: "午餐", ratio: 0.35, eatingOutMultiplier: false, hiddenOil15g: false, items: [] },
    { id: "snack", name: "加餐", ratio: 0.1, eatingOutMultiplier: false, hiddenOil15g: false, items: [] },
    { id: "dinner", name: "晚餐", ratio: 0.3, eatingOutMultiplier: false, hiddenOil15g: false, items: [] },
  ];
}

export function createDefaultDailyMealRecord(date: string): DailyMealRecord {
  return {
    date,
    dayTypeOverride: null,
    meals: createDefaultMealSections(),
    customItems: [],
  };
}

export function getDefaultGramsForCategory(category: string): number {
  switch (category) {
    case "主食":
      return 120;
    case "肉类":
      return 150;
    case "蔬菜":
      return 200;
    case "水果":
      return 150;
    case "豆类":
      return 120;
    case "乳制品":
      return 200;
    case "坚果":
      return 15;
    case "补剂":
      return 30;
    case "食物配料":
      return 10;
    default:
      return 100;
  }
}

export function getCategoryGramBounds(category: string): { minGrams: number; maxGrams: number } {
  switch (category) {
    case "主食":
      return { minGrams: 0, maxGrams: 500 };
    case "肉类":
      return { minGrams: 0, maxGrams: 600 };
    case "蔬菜":
      return { minGrams: 50, maxGrams: 400 };
    case "水果":
      return { minGrams: 0, maxGrams: 300 };
    case "豆类":
      return { minGrams: 0, maxGrams: 300 };
    case "乳制品":
      return { minGrams: 0, maxGrams: 450 };
    case "坚果":
      return { minGrams: 0, maxGrams: 40 };
    case "补剂":
      return { minGrams: 0, maxGrams: 60 };
    case "食物配料":
      return { minGrams: 0, maxGrams: 30 };
    default:
      return { minGrams: 0, maxGrams: 250 };
  }
}

export function createMealFoodItem(food: CatalogFoodItem, grams?: number): MealFoodItem {
  const bounds = getCategoryGramBounds(food.category);
  const initialGrams =
    grams != null && Number.isFinite(grams) && grams >= 0
      ? grams
      : getDefaultGramsForCategory(food.category);

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    foodId: food.id,
    name: food.name,
    category: food.category,
    weightBasis: String(food.weightBasis ?? "raw"),
    grams: Math.round(initialGrams * 10) / 10,
    locked: false,
    minGrams: bounds.minGrams,
    maxGrams: bounds.maxGrams,
    kcalPer100g: Number(food.kcalPer100g) || 0,
    proteinPer100g: Number(food.proteinPer100g) || 0,
    carbsPer100g: Number(food.carbsPer100g) || 0,
    fatPer100g: Number(food.fatPer100g) || 0,
  };
}

export function applyMealModifiers(base: MacroTotals, modifier: Partial<MealModifier>): MacroTotals {
  let proteinG = Math.max(0, Math.round(base.proteinG));
  let carbsG = Math.max(0, Math.round(base.carbsG));
  let fatG = Math.max(0, Math.round(base.fatG));

  if (modifier.eatingOutMultiplier) {
    // Restaurant meals typically add ~18% hidden calories mostly from cooking oil & sauces.
    const extraKcal = Math.round(base.kcal * 0.18);
    fatG += Math.round((extraKcal * 0.7) / 9);
    carbsG += Math.round((extraKcal * 0.3) / 4);
  }

  if (modifier.hiddenOil15g) {
    fatG += 15;
  }

  const kcal =
    modifier.eatingOutMultiplier || modifier.hiddenOil15g
      ? 4 * proteinG + 4 * carbsG + 9 * fatG
      : Math.round(base.kcal);

  return { kcal, proteinG, carbsG, fatG };
}

export function calculateItemMacros(
  item: Pick<MealFoodItem, "grams" | "kcalPer100g" | "proteinPer100g" | "carbsPer100g" | "fatPer100g">,
): MacroTotals {
  const ratio = Math.max(0, Number(item.grams) || 0) / 100;
  return {
    kcal: Math.round((Number(item.kcalPer100g) || 0) * ratio),
    proteinG: Math.round((Number(item.proteinPer100g) || 0) * ratio * 10) / 10,
    carbsG: Math.round((Number(item.carbsPer100g) || 0) * ratio * 10) / 10,
    fatG: Math.round((Number(item.fatPer100g) || 0) * ratio * 10) / 10,
  };
}

function calculateItemMacrosExact(item: MealFoodItem): MacroTotals {
  const ratio = Math.max(0, Number(item.grams) || 0) / 100;
  return {
    kcal: (Number(item.kcalPer100g) || 0) * ratio,
    proteinG: (Number(item.proteinPer100g) || 0) * ratio,
    carbsG: (Number(item.carbsPer100g) || 0) * ratio,
    fatG: (Number(item.fatPer100g) || 0) * ratio,
  };
}

function applyMealModifiersExact(base: MacroTotals, modifier: Partial<MealModifier>): MacroTotals {
  let proteinG = Math.max(0, base.proteinG);
  let carbsG = Math.max(0, base.carbsG);
  let fatG = Math.max(0, base.fatG);

  if (modifier.eatingOutMultiplier) {
    const extraKcal = base.kcal * 0.18;
    fatG += (extraKcal * 0.7) / 9;
    carbsG += (extraKcal * 0.3) / 4;
  }

  if (modifier.hiddenOil15g) {
    fatG += 15;
  }

  const kcal =
    modifier.eatingOutMultiplier || modifier.hiddenOil15g
      ? 4 * proteinG + 4 * carbsG + 9 * fatG
      : base.kcal;

  return { kcal, proteinG, carbsG, fatG };
}

function summarizeDailyIntakeExact(record: Pick<DailyMealRecord, "meals" | "customItems">): MacroTotals {
  const totals: MacroTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const section of record.meals) {
    const rawTotals: MacroTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    for (const item of section.items) {
      const m = calculateItemMacrosExact(item);
      rawTotals.kcal += m.kcal;
      rawTotals.proteinG += m.proteinG;
      rawTotals.carbsG += m.carbsG;
      rawTotals.fatG += m.fatG;
    }
    const mealTotals = applyMealModifiersExact(rawTotals, section);
    totals.kcal += mealTotals.kcal;
    totals.proteinG += mealTotals.proteinG;
    totals.carbsG += mealTotals.carbsG;
    totals.fatG += mealTotals.fatG;
  }

  for (const item of record.customItems) {
    const adjusted = applyMealModifiersExact(item, item);
    totals.kcal += adjusted.kcal;
    totals.proteinG += adjusted.proteinG;
    totals.carbsG += adjusted.carbsG;
    totals.fatG += adjusted.fatG;
  }

  return totals;
}

export function calculateMealSectionMacros(section: DailyMealSection): MacroTotals {
  const rawTotals: MacroTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const item of section.items) {
    const m = calculateItemMacrosExact(item);
    rawTotals.kcal += m.kcal;
    rawTotals.proteinG += m.proteinG;
    rawTotals.carbsG += m.carbsG;
    rawTotals.fatG += m.fatG;
  }
  return applyMealModifiers(rawTotals, section);
}

export function summarizeDailyIntake(
  record: Pick<DailyMealRecord, "meals" | "customItems">,
): MacroTotals & { itemCount: number; filledMealCount: number } {
  const totals: MacroTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  let itemCount = 0;
  let filledMealCount = 0;

  for (const section of record.meals) {
    if (section.items.length > 0) {
      filledMealCount += 1;
      itemCount += section.items.length;
    }
    const mealTotals = calculateMealSectionMacros(section);
    totals.kcal += mealTotals.kcal;
    totals.proteinG += mealTotals.proteinG;
    totals.carbsG += mealTotals.carbsG;
    totals.fatG += mealTotals.fatG;
  }

  for (const item of record.customItems) {
    itemCount += 1;
    const adjusted = applyMealModifiers(item, item);
    totals.kcal += adjusted.kcal;
    totals.proteinG += adjusted.proteinG;
    totals.carbsG += adjusted.carbsG;
    totals.fatG += adjusted.fatG;
  }

  return {
    ...totals,
    itemCount,
    filledMealCount,
  };
}

function roundSolvedGrams(grams: number): number {
  if (grams <= 0) return 0;
  if (grams < 10) return Math.round(grams * 2) / 2;
  return Math.round(grams);
}

function evaluateSolveLoss(totals: MacroTotals, target: MacroTotals): number {
  const pErr = totals.proteinG - target.proteinG;
  const cErr = totals.carbsG - target.carbsG;
  const fErr = totals.fatG - target.fatG;
  const kErr = totals.kcal - target.kcal;

  const proteinWeight = pErr < 0 ? 6.0 : 3.5;
  const carbsWeight = 3.0;
  const fatWeight = 5.0;
  const kcalWeight = 0.04;
  const surplusPenalty = kErr > 40 ? (kErr - 40) * (kErr - 40) * 0.25 : 0;

  return (
    proteinWeight * pErr * pErr +
    carbsWeight * cErr * cErr +
    fatWeight * fErr * fErr +
    kcalWeight * kErr * kErr +
    surplusPenalty
  );
}

/**
 * 在保留所有锁定条目（locked=true）与临时自由补录项不变的前提下，
 * 按品类上下限自动求解未锁定食物克重，逼近当日宏量与热量目标。
 */
export function solveMealGrams(
  meals: DailyMealSection[],
  target: MacroTotals,
  customItems: CustomMealItem[] = [],
): SolveMealGramsResult {
  const clonedMeals: DailyMealSection[] = meals.map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item })),
  }));

  let lockedCount = 0;
  const adjustableRefs: Array<{
    section: DailyMealSection;
    item: MealFoodItem;
    min: number;
    max: number;
    defaultG: number;
  }> = [];

  for (const section of clonedMeals) {
    for (const item of section.items) {
      if (item.locked) {
        lockedCount += 1;
        continue;
      }
      const bounds = getCategoryGramBounds(item.category);
      const min = item.minGrams ?? bounds.minGrams;
      const max = item.maxGrams ?? bounds.maxGrams;
      const defaultG = getDefaultGramsForCategory(item.category);
      if (item.grams <= 0) {
        item.grams = Math.min(max, Math.max(min, defaultG));
      } else {
        item.grams = Math.min(max, Math.max(min, item.grams));
      }
      adjustableRefs.push({ section, item, min, max, defaultG });
    }
  }

  if (adjustableRefs.length > 0) {
    const computeScore = () => {
      const sum = summarizeDailyIntakeExact({ meals: clonedMeals, customItems });
      let reg = 0;
      for (const ref of adjustableRefs) {
        const diff = (ref.item.grams - ref.defaultG) / Math.max(ref.max - ref.min, 1);
        reg += diff * diff * 0.3;
      }
      return evaluateSolveLoss(sum, target) + reg;
    };

    let bestScore = computeScore();
    const passes = 30;
    for (let pass = 0; pass < passes; pass += 1) {
      const startScore = bestScore;
      for (const ref of adjustableRefs) {
        const isSmallPortion = ref.max <= 60;
        const steps = isSmallPortion ? [10, 5, 2, 1, 0.5] : [50, 25, 10, 5, 2, 1];
        for (const step of steps) {
          let improved = true;
          let guard = 0;
          while (improved && guard < 25) {
            improved = false;
            guard += 1;
            const orig = ref.item.grams;
            for (const dir of [-1, 1] as const) {
              const candidate = Math.min(ref.max, Math.max(ref.min, orig + dir * step));
              if (candidate === orig) continue;
              ref.item.grams = candidate;
              const nextScore = computeScore();
              if (nextScore + 1e-6 < bestScore) {
                bestScore = nextScore;
                improved = true;
                break;
              }
              ref.item.grams = orig;
            }
          }
        }
      }
      if (startScore - bestScore < 1e-4) {
        break;
      }
    }

    for (const ref of adjustableRefs) {
      ref.item.grams = Math.min(ref.max, Math.max(ref.min, roundSolvedGrams(ref.item.grams)));
    }
  }

  const totals = summarizeDailyIntake({ meals: clonedMeals, customItems });
  return {
    meals: clonedMeals,
    totals: {
      kcal: totals.kcal,
      proteinG: totals.proteinG,
      carbsG: totals.carbsG,
      fatG: totals.fatG,
    },
    delta: {
      kcal: Math.round(totals.kcal - target.kcal),
      proteinG: Math.round(totals.proteinG - target.proteinG),
      carbsG: Math.round(totals.carbsG - target.carbsG),
      fatG: Math.round(totals.fatG - target.fatG),
    },
    solvedCount: adjustableRefs.length,
    lockedCount,
  };
}
