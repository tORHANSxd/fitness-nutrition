import type { User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import {
  archiveCustomFood,
  createCustomFood,
  exportUserBackupJson,
  importUserBackupJson,
  listAllDailyLogs,
  listBodyMetrics,
  listCatalogFoods,
  listDailyLogsInRange,
  saveDailyLog,
  updateCustomFood,
  upsertBodyMetric,
} from "@/db/repositories";
import { createDefaultDailyMealRecord, createMealFoodItem, summarizeDailyIntake } from "@/domain/meals";

const localUser = {
  id: "local-test-user-v2",
  email: "local@preview.test",
  app_metadata: { provider: "local-preview" },
  user_metadata: {},
  aud: "authenticated",
  created_at: "2026-12-11T00:00:00.000Z",
} as unknown as User;

describe("Repository layer (local store isolation & invariants)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("performs idempotent upsert on body_metrics for same recorded_on", async () => {
    await upsertBodyMetric({ logDate: "2026-12-11", weightKg: 89.2, bodyFatPct: 24.0 }, localUser);
    await upsertBodyMetric({ logDate: "2026-12-11", weightKg: 88.5, bodyFatPct: 23.3 }, localUser);

    const logs = await listBodyMetrics(localUser, 10);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.weightKg).toBe(88.5);
    expect(logs[0]?.bodyFatPct).toBe(23.3);
  });

  it("keeps historical daily log snapshot immutable when food nutrition changes or is archived", async () => {
    const food = await createCustomFood(localUser, {
      name: "鲜切鸡胸肉",
      category: "肉类",
      kcalPer100g: 116,
      proteinPer100g: 23.5,
      carbsPer100g: 0.6,
      fatPer100g: 2.2,
      weightBasis: "raw",
    });

    const record = createDefaultDailyMealRecord("2026-12-10");
    record.meals[1].items.push(createMealFoodItem(food, 200));

    await saveDailyLog(localUser, {
      record,
      resolvedDayType: "training",
      resistanceSets: 16,
      cardioMinutes: 20,
    });

    // Mutate food nutrition and then soft-archive it
    await updateCustomFood(localUser, food, { kcalPer100g: 250, proteinPer100g: 10 });
    await archiveCustomFood(localUser, food.id);

    const catalog = await listCatalogFoods(localUser);
    expect(catalog.customFoods.find((f) => f.id === food.id)).toBeUndefined();

    const history = await listDailyLogsInRange(localUser, "2026-12-01", "2026-12-11");
    const savedDay = history["2026-12-10"];
    expect(savedDay).toBeDefined();
    const summary = summarizeDailyIntake(savedDay);
    expect(summary.kcal).toBe(232); // 200g * 116 / 100 = 232 kcal unchanged!
    expect(summary.proteinG).toBe(47);
  });

  it("exports signed SHA-256 backup and restores cleanly after clearing storage", async () => {
    await upsertBodyMetric({ logDate: "2026-12-11", weightKg: 88.5 }, localUser);
    const json = await exportUserBackupJson(localUser);

    window.localStorage.clear();
    expect(await listBodyMetrics(localUser, 10)).toHaveLength(0);

    const restored = await importUserBackupJson(localUser, json);
    expect(restored.restoredBodyMetrics).toBe(1);
    const after = await listBodyMetrics(localUser, 10);
    expect(after[0]?.weightKg).toBe(88.5);
  });

  it("loads all historical daily logs beyond 90 days in a single call", async () => {
    const food = await createCustomFood(localUser, {
      name: "全麦面包",
      category: "主食",
      kcalPer100g: 246,
      proteinPer100g: 9.5,
      carbsPer100g: 44,
      fatPer100g: 3.5,
      weightBasis: "ready_to_eat",
    });

    for (const date of ["2026-06-08", "2026-07-09", "2026-12-11"]) {
      const rec = createDefaultDailyMealRecord(date);
      rec.meals[0].items.push(createMealFoodItem(food, 100));
      await saveDailyLog(localUser, {
        record: rec,
        resolvedDayType: "training",
        resistanceSets: 16,
        cardioMinutes: 20,
      });
    }

    const all = await listAllDailyLogs(localUser, 500);
    expect(Object.keys(all).sort()).toEqual(["2026-06-08", "2026-07-09", "2026-12-11"]);
    expect(summarizeDailyIntake(all["2026-06-08"]).kcal).toBe(246);
  });
});
