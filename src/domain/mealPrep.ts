export interface MealPrepPreset {
  id: string;
  name: string;
  rawWeightG: number;
  cookedWeightG: number;
  portions: number;
}

export interface MealPrepSplitInput {
  rawWeightG: number;
  cookedWeightG: number;
  portions: number;
}

export interface MealPrepSplitResult {
  valid: boolean;
  perPortionCookedG: number;
  perPortionRawG: number;
  yieldRatio: number;
}

export const MEAL_PREP_PRESETS: MealPrepPreset[] = [
  { id: "rice", name: "杂粮米饭", rawWeightG: 400, cookedWeightG: 920, portions: 4 },
  { id: "chicken", name: "去皮鸡腿肉", rawWeightG: 800, cookedWeightG: 600, portions: 4 },
  { id: "beef-shank", name: "卤牛腱", rawWeightG: 1000, cookedWeightG: 650, portions: 5 },
  { id: "pork-tenderloin", name: "猪里脊", rawWeightG: 600, cookedWeightG: 450, portions: 3 },
];

export function calculateMealPrepSplit(input: MealPrepSplitInput): MealPrepSplitResult {
  const { rawWeightG, cookedWeightG, portions } = input;
  if (
    !Number.isFinite(rawWeightG) ||
    !Number.isFinite(cookedWeightG) ||
    !Number.isFinite(portions) ||
    rawWeightG <= 0 ||
    cookedWeightG <= 0 ||
    portions < 1
  ) {
    return {
      valid: false,
      perPortionCookedG: 0,
      perPortionRawG: 0,
      yieldRatio: 0,
    };
  }

  const safePortions = Math.max(1, Math.round(portions));
  return {
    valid: true,
    perPortionCookedG: Math.round((cookedWeightG / safePortions) * 10) / 10,
    perPortionRawG: Math.round((rawWeightG / safePortions) * 10) / 10,
    yieldRatio: Math.round((cookedWeightG / rawWeightG) * 100) / 100,
  };
}
