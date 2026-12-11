import type { DayType } from "./metabolism";

export interface MealPreset {
  id: string;
  slot: "breakfast" | "snack" | "main";
  dayType?: DayType;
  name: string;
  subtitle: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface MealModifier {
  eatingOutMultiplier: boolean;
  hiddenOil15g: boolean;
}

export interface MealSlotState {
  checked: boolean;
  presetId: string;
  eatingOutMultiplier: boolean;
  hiddenOil15g: boolean;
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
  slots: {
    breakfast: MealSlotState;
    snack: MealSlotState;
    lunch: MealSlotState;
    dinner: MealSlotState;
  };
  customItems: CustomMealItem[];
}

export interface MacroTotals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export const BREAKFAST_PRESET: MealPreset = {
  id: "breakfast-oats-apple-egg",
  slot: "breakfast",
  name: "燕麦苹果水煮蛋早餐",
  subtitle: "燕麦 60g + 苹果 + 水煮蛋 2 枚 + 蛋白饮",
  kcal: 480,
  proteinG: 33,
  carbsG: 60,
  fatG: 12,
};

export const SNACK_PRESETS: Record<DayType, MealPreset> = {
  training: {
    id: "snack-beef-bread",
    slot: "snack",
    dayType: "training",
    name: "全麦面包卤牛腱",
    subtitle: "训练日碳水补充 · 练前/练后快补",
    kcal: 380,
    proteinG: 37,
    carbsG: 40,
    fatG: 8,
  },
  rest: {
    id: "snack-apple-yogurt",
    slot: "snack",
    dayType: "rest",
    name: "烤苹果酸奶碗",
    subtitle: "休息日轻碳加餐 · 控糖高饱腹",
    kcal: 260,
    proteinG: 28,
    carbsG: 28,
    fatG: 4,
  },
};

export const MAIN_MEAL_PRESETS: MealPreset[] = [
  {
    id: "main-pork-broccoli",
    slot: "main",
    name: "西兰花炒猪里脊杂粮饭",
    subtitle: "猪里脊 + 西兰花 + 杂粮饭",
    kcal: 620,
    proteinG: 50,
    carbsG: 60,
    fatG: 20,
  },
  {
    id: "main-chicken-potato",
    slot: "main",
    name: "烤去皮鸡腿土豆碗",
    subtitle: "去皮鸡腿肉 + 烤土豆 + 蔬菜",
    kcal: 620,
    proteinG: 49,
    carbsG: 61,
    fatG: 20,
  },
  {
    id: "main-beef-pepper",
    slot: "main",
    name: "彩椒炒牛肉杂粮饭",
    subtitle: "瘦牛肉 + 彩椒 + 杂粮饭",
    kcal: 620,
    proteinG: 51,
    carbsG: 59,
    fatG: 20,
  },
];

export function createDefaultDailyMealRecord(date: string): DailyMealRecord {
  return {
    date,
    dayTypeOverride: null,
    slots: {
      breakfast: {
        checked: false,
        presetId: BREAKFAST_PRESET.id,
        eatingOutMultiplier: false,
        hiddenOil15g: false,
      },
      snack: {
        checked: false,
        presetId: SNACK_PRESETS.training.id,
        eatingOutMultiplier: false,
        hiddenOil15g: false,
      },
      lunch: {
        checked: false,
        presetId: MAIN_MEAL_PRESETS[0].id,
        eatingOutMultiplier: false,
        hiddenOil15g: false,
      },
      dinner: {
        checked: false,
        presetId: MAIN_MEAL_PRESETS[1].id,
        eatingOutMultiplier: false,
        hiddenOil15g: false,
      },
    },
    customItems: [],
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

export function resolveSlotPreset(
  slotKey: keyof DailyMealRecord["slots"],
  presetId: string,
  dayType: DayType,
): MealPreset {
  if (slotKey === "breakfast") return BREAKFAST_PRESET;
  if (slotKey === "snack") return SNACK_PRESETS[dayType];
  return MAIN_MEAL_PRESETS.find((item) => item.id === presetId) ?? MAIN_MEAL_PRESETS[0];
}

export function summarizeDailyIntake(
  record: DailyMealRecord,
  dayType: DayType,
): MacroTotals & { checkedCount: number; totalSlots: number } {
  const totals: MacroTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  let checkedCount = 0;

  (Object.keys(record.slots) as Array<keyof DailyMealRecord["slots"]>).forEach((slotKey) => {
    const slot = record.slots[slotKey];
    if (!slot.checked) return;
    checkedCount += 1;
    const preset = resolveSlotPreset(slotKey, slot.presetId, dayType);
    const adjusted = applyMealModifiers(preset, slot);
    totals.kcal += adjusted.kcal;
    totals.proteinG += adjusted.proteinG;
    totals.carbsG += adjusted.carbsG;
    totals.fatG += adjusted.fatG;
  });

  for (const item of record.customItems) {
    const adjusted = applyMealModifiers(item, item);
    totals.kcal += adjusted.kcal;
    totals.proteinG += adjusted.proteinG;
    totals.carbsG += adjusted.carbsG;
    totals.fatG += adjusted.fatG;
  }

  return {
    ...totals,
    checkedCount,
    totalSlots: 4,
  };
}
