import { describe, expect, it } from "vitest";
import { GLOBAL_CORE_FOODS } from "@/domain/globalFoods";
import { calculateMealPrepSplit } from "@/domain/mealPrep";
import {
  applyMealModifiers,
  canToggleRawCooked,
  createDefaultDailyMealRecord,
  createMealFoodItem,
  fromDisplayWeightGrams,
  resolveCookedRawRatio,
  solveMealGrams,
  summarizeDailyIntake,
  toDisplayWeightGrams,
} from "@/domain/meals";

describe("free-form daily meals, gram solver, and meal-prep splitter", () => {
  it("starts each day empty with zero preset foods and computes macros from user-picked items", () => {
    const record = createDefaultDailyMealRecord("2026-12-11");
    expect(record.meals).toHaveLength(4);
    expect(record.meals.every((m) => m.items.length === 0)).toBe(true);

    const emptySum = summarizeDailyIntake(record);
    expect(emptySum.kcal).toBe(0);
    expect(emptySum.itemCount).toBe(0);
    expect(emptySum.filledMealCount).toBe(0);

    const rice = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-rice-white-raw")!;
    const chicken = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-chicken-breast-raw")!;

    record.meals[1].items.push(createMealFoodItem(rice, 150));
    record.meals[1].items.push(createMealFoodItem(chicken, 200));

    const filledSum = summarizeDailyIntake(record);
    // rice 150g = 519 kcal (P 11.55, C 116.1, F 0.9); chicken 200g = 232 kcal (P 47, C 1.2, F 4.4)
    expect(filledSum.kcal).toBe(751);
    expect(filledSum.proteinG).toBe(59);
    expect(filledSum.carbsG).toBe(117);
    expect(filledSum.fatG).toBe(5);
    expect(filledSum.itemCount).toBe(2);
    expect(filledSum.filledMealCount).toBe(1);
  });

  it("solves unlocked food grams to hit daily targets while preserving locked items", () => {
    const record = createDefaultDailyMealRecord("2026-12-11");
    const oats = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-oats-raw")!;
    const egg = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-egg-whole-raw")!;
    const rice = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-rice-white-raw")!;
    const chicken = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-chicken-breast-raw")!;
    const broccoli = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-broccoli-raw")!;
    const oil = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-cooking-oil-rte")!;

    const lockedOil = { ...createMealFoodItem(oil, 15), locked: true };
    record.meals[0].items.push(createMealFoodItem(oats, 60));
    record.meals[0].items.push(createMealFoodItem(egg, 120));
    record.meals[1].items.push(createMealFoodItem(rice, 120));
    record.meals[1].items.push(createMealFoodItem(chicken, 150));
    record.meals[1].items.push(createMealFoodItem(broccoli, 200));
    record.meals[1].items.push(lockedOil);

    const target = { kcal: 2000, proteinG: 165, carbsG: 225, fatG: 50 };
    const solved = solveMealGrams(record.meals, target, record.customItems);

    expect(solved.solvedCount).toBe(5);
    expect(solved.lockedCount).toBe(1);
    const oilAfter = solved.meals[1].items.find((i) => i.id === lockedOil.id)!;
    expect(oilAfter.grams).toBe(15);

    expect(Math.abs(solved.delta.kcal)).toBeLessThanOrEqual(45);
    expect(Math.abs(solved.delta.proteinG)).toBeLessThanOrEqual(5);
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

  it("defaults minGrams and maxGrams to null and respects explicit custom bounds during solving", () => {
    const rice = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-rice-white-raw")!;
    const chicken = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-chicken-breast-raw")!;

    const riceItem = createMealFoodItem(rice, 150);
    expect(riceItem.minGrams).toBeNull();
    expect(riceItem.maxGrams).toBeNull();

    const constrainedChicken = {
      ...createMealFoodItem(chicken, 150),
      minGrams: 180,
      maxGrams: 220,
    };

    const solved = solveMealGrams(
      [
        {
          id: "lunch",
          name: "午餐",
          ratio: 0.4,
          eatingOutMultiplier: false,
          hiddenOil15g: false,
          items: [riceItem, constrainedChicken],
        },
      ],
      { kcal: 1400, proteinG: 70, carbsG: 240, fatG: 15 },
      [],
    );

    const solvedRice = solved.meals[0].items[0];
    const solvedChicken = solved.meals[0].items[1];
    expect(solvedChicken.grams).toBeGreaterThanOrEqual(180);
    expect(solvedChicken.grams).toBeLessThanOrEqual(220);
    expect(solvedRice.grams).toBeGreaterThan(250);
  });

  it("converts raw/cooked display weights accurately without mutating underlying macros", () => {
    const rice = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-rice-white-raw")!; // raw, ratio 2.3
    const chicken = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-chicken-breast-raw")!; // raw, ratio 0.72
    const oil = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-cooking-oil-rte")!; // ready_to_eat, ratio null

    const riceItem = createMealFoodItem(rice, 100);
    expect(canToggleRawCooked(riceItem, rice.cookedRawRatio)).toBe(true);
    const riceRatio = resolveCookedRawRatio(riceItem, rice.cookedRawRatio);
    expect(riceRatio).toEqual({ ratio: 2.3, source: "custom" });

    const cookedRiceGrams = toDisplayWeightGrams(riceItem.grams, "raw", "cooked", riceRatio.ratio);
    expect(cookedRiceGrams).toBe(230);
    expect(fromDisplayWeightGrams(cookedRiceGrams, "raw", "cooked", riceRatio.ratio)).toBe(100);

    const chickenItem = createMealFoodItem(chicken, 150);
    const chickenRatio = resolveCookedRawRatio(chickenItem, chicken.cookedRawRatio);
    expect(toDisplayWeightGrams(150, "raw", "cooked", chickenRatio.ratio)).toBe(108);
    expect(fromDisplayWeightGrams(108, "raw", "cooked", chickenRatio.ratio)).toBe(150);

    // Cooked native -> raw display
    expect(toDisplayWeightGrams(230, "cooked", "raw", 2.3)).toBe(100);
    expect(fromDisplayWeightGrams(100, "cooked", "raw", 2.3)).toBe(230);

    // Ready-to-eat item without ratio is not toggleable
    const oilItem = createMealFoodItem(oil, 10);
    expect(canToggleRawCooked(oilItem, oil.cookedRawRatio)).toBe(false);
  });

  it("recovers exact cooked weights like 300g across 2-decimal raw storage and creates UUID ids", () => {
    const brownRice = GLOBAL_CORE_FOODS.find((f) => f.id === "cn-brown-rice-raw")!; // ratio 2.25
    const riceItem = createMealFoodItem(brownRice, 60);
    expect(riceItem.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

    const storedRaw = fromDisplayWeightGrams(300, "raw", "cooked", 2.25);
    expect(storedRaw).toBe(133.33);
    expect(toDisplayWeightGrams(storedRaw, "raw", "cooked", 2.25)).toBe(300);

    for (const ratio of [2.3, 2.25, 1.8, 0.72, 0.68, 0.75, 0.8, 2.8]) {
      const stored = fromDisplayWeightGrams(300, "raw", "cooked", ratio);
      expect(toDisplayWeightGrams(stored, "raw", "cooked", ratio)).toBe(300);
    }
  });
});
