import { describe, expect, it } from "vitest";
import { createSignedBackup, parseAndVerifyBackup } from "@/db/backup";
import {
  bodyMetricInputSchema,
  createFoodInputSchema,
  dailyLogUpsertSchema,
} from "@/db/validators";

describe("Zod boundary validators", () => {
  it("rejects negative, NaN, >950 kcal, and >105g P+C+F sum on foods", () => {
    expect(() =>
      createFoodInputSchema.parse({
        name: "千焦误填食物",
        category: "主食",
        kcal_per_100g: 1450,
        protein_g_per_100g: 10,
        carbs_g_per_100g: 70,
        fat_g_per_100g: 2,
        weight_basis: "raw",
      }),
    ).toThrow();

    expect(() =>
      createFoodInputSchema.parse({
        name: "宏量溢出食物",
        category: "肉类",
        kcal_per_100g: 450,
        protein_g_per_100g: 60,
        carbs_g_per_100g: 30,
        fat_g_per_100g: 20,
        weight_basis: "raw",
      }),
    ).toThrow();

    expect(() =>
      createFoodInputSchema.parse({
        name: "负数热量",
        category: "蔬菜",
        kcal_per_100g: -10,
        protein_g_per_100g: 1,
        carbs_g_per_100g: 2,
        fat_g_per_100g: 0,
        weight_basis: "raw",
      }),
    ).toThrow();

    expect(() =>
      createFoodInputSchema.parse({
        name: "NaN食物",
        category: "蔬菜",
        kcal_per_100g: Number.NaN,
        protein_g_per_100g: 1,
        carbs_g_per_100g: 2,
        fat_g_per_100g: 0,
        weight_basis: "raw",
      }),
    ).toThrow();
  });

  it("rejects out-of-range body weight and body fat percentage", () => {
    expect(() =>
      bodyMetricInputSchema.parse({
        recorded_on: "2026-12-11",
        fasted_weight_kg: 15,
      }),
    ).toThrow();

    expect(() =>
      bodyMetricInputSchema.parse({
        recorded_on: "2026-12-11",
        fasted_weight_kg: 350,
      }),
    ).toThrow();

    expect(() =>
      bodyMetricInputSchema.parse({
        recorded_on: "2026-12-11",
        inbody_bf_pct: 2,
      }),
    ).toThrow();

    expect(() =>
      bodyMetricInputSchema.parse({
        recorded_on: "2026-12-11",
        inbody_bf_pct: 70,
      }),
    ).toThrow();

    const valid = bodyMetricInputSchema.parse({
      recorded_on: "2026-12-11",
      fasted_weight_kg: 88.5,
      inbody_bf_pct: 23.3,
    });
    expect(valid.fasted_weight_kg).toBe(88.5);
  });

  it("enforces snapshot fields and finite numbers on daily log upsert", () => {
    expect(() =>
      dailyLogUpsertSchema.parse({
        recorded_on: "2026-12-11",
        day_type: "train",
        day_type_overridden: false,
        resistance_sets: 16,
        cardio_min: 20,
        meal_sections: [],
        items: [
          {
            meal_slot: "lunch",
            sort_order: 0,
            food_id: null,
            is_ad_hoc: true,
            food_name_snapshot: "鸡胸肉",
            food_category_snapshot: "肉类",
            weight_basis_snapshot: "raw",
            weight_g: 150,
            locked: false,
            dine_out_multiplier: 1,
            hidden_oil_g: 0,
            snapshot_kcal: -5,
            snapshot_protein_g: 35,
            snapshot_carbs_g: 0,
            snapshot_fat_g: 3,
            snapshot_kcal_per_100g: 116,
            snapshot_protein_g_per_100g: 23.5,
            snapshot_carbs_g_per_100g: 0.6,
            snapshot_fat_g_per_100g: 2.2,
          },
        ],
      }),
    ).toThrow();
  });

  it("detects tampered SHA-256 backup payload", async () => {
    const envelope = await createSignedBackup({
      user_profiles: [],
      body_metrics: [{ recorded_on: "2026-12-11", fasted_weight_kg: 88.5, morning_weight_confirmed: true }],
      nutrition_targets: [],
      foods: [],
      meal_presets: [],
      daily_logs: [],
    });

    const json = JSON.stringify(envelope);
    const verified = await parseAndVerifyBackup(json);
    expect(verified.tables.body_metrics).toHaveLength(1);

    const tampered = json.replace("88.5", "77.5");
    await expect(parseAndVerifyBackup(tampered)).rejects.toThrow(/SHA-256/);
  });
});
