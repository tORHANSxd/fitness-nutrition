import { describe, expect, it } from "vitest";
import { calculateMealPrepSplit } from "@/domain/mealPrep";
import {
  BREAKFAST_PRESET,
  MAIN_MEAL_PRESETS,
  SNACK_PRESETS,
  applyMealModifiers,
  createDefaultDailyMealRecord,
  summarizeDailyIntake,
} from "@/domain/meals";

describe("modular meal presets and meal-prep splitter", () => {
  it("sums all 4 checked preset meals to 2100 kcal on training days and 1980 kcal on rest days", () => {
    expect(BREAKFAST_PRESET.kcal).toBe(480);
    expect(SNACK_PRESETS.training.kcal).toBe(380);
    expect(SNACK_PRESETS.rest.kcal).toBe(260);
    expect(MAIN_MEAL_PRESETS.every((m) => m.kcal === 620)).toBe(true);

    const record = createDefaultDailyMealRecord("2026-12-11");
    record.slots.breakfast.checked = true;
    record.slots.snack.checked = true;
    record.slots.lunch.checked = true;
    record.slots.dinner.checked = true;

    const trainingSum = summarizeDailyIntake(record, "training");
    expect(trainingSum.kcal).toBe(2100);
    expect(trainingSum.checkedCount).toBe(4);

    const restSum = summarizeDailyIntake(record, "rest");
    expect(restSum.kcal).toBe(1980);
  });

  it("applies eating-out x1.18 and +15g hidden cooking oil modifiers cleanly", () => {
    const base = { kcal: 620, proteinG: 50, carbsG: 60, fatG: 20 };
    const eatingOut = applyMealModifiers(base, { eatingOutMultiplier: true, hiddenOil15g: false });
    expect(eatingOut.proteinG).toBe(50);
    expect(eatingOut.kcal).toBeGreaterThanOrEqual(725);
    expect(eatingOut.kcal).toBeLessThanOrEqual(740);

    const hiddenOil = applyMealModifiers(base, { eatingOutMultiplier: false, hiddenOil15g: true });
    expect(hiddenOil.fatG).toBe(35);
    expect(hiddenOil.kcal).toBe(620 + 135);
  });

  it("splits cooked meal prep batches evenly and handles invalid inputs", () => {
    const valid = calculateMealPrepSplit({ rawWeightG: 400, cookedWeightG: 920, portions: 4 });
    expect(valid).toEqual({
      valid: true,
      perPortionCookedG: 230,
      perPortionRawG: 100,
      yieldRatio: 2.3,
    });

    const invalid = calculateMealPrepSplit({ rawWeightG: 0, cookedWeightG: 500, portions: 3 });
    expect(invalid.valid).toBe(false);
  });
});
