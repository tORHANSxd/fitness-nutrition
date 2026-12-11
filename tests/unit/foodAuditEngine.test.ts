import { describe, expect, it } from "vitest";
import {
  auditFoodCatalog,
  auditSingleFood,
  evaluateFormMacros,
} from "@/domain/foodAuditEngine";
import { GLOBAL_CORE_FOODS, type CatalogFoodItem } from "@/domain/globalFoods";

function makeFood(overrides: Partial<CatalogFoodItem>): CatalogFoodItem {
  return {
    id: "test-food-1",
    name: "测试食物",
    category: "主食",
    kcalPer100g: 100,
    proteinPer100g: 10,
    carbsPer100g: 10,
    fatPer100g: 2.2,
    weightBasis: "raw",
    source: "user",
    ...overrides,
  };
}

describe("foodAuditEngine", () => {
  it("passes 100% of GLOBAL_CORE_FOODS without errors or warnings", () => {
    const report = auditFoodCatalog(GLOBAL_CORE_FOODS, { checkDuplicates: false });
    const failures = report.results.filter((r) => r.verdict !== "PASS");
    expect(failures).toEqual([]);
    expect(report.summary.passCount).toBe(GLOBAL_CORE_FOODS.length);
  });

  it("detects GB 28050 kJ mistakenly entered as kcal and calculates ÷4.184 fix", () => {
    const dirty = makeFood({
      name: "即食全麦饼干",
      kcalPer100g: 1500,
      proteinPer100g: 9,
      carbsPer100g: 68,
      fatPer100g: 5.5,
      weightBasis: "ready_to_eat",
    });

    const result = auditSingleFood(dirty);
    expect(result.verdict).toBe("AUTO_FIX");
    expect(result.issues.map((i) => i.code)).toContain("KJ_ENTERED_AS_KCAL");
    expect(result.suggestedFix?.kcalPer100g).toBeCloseTo(358.5, 1);
  });

  it("detects macro/calorie mismatch when serving kcal is mixed with per-100g macros", () => {
    const dirty = makeFood({
      name: "某坚果燕麦脆",
      kcalPer100g: 140,
      proteinPer100g: 10,
      carbsPer100g: 60,
      fatPer100g: 16,
      weightBasis: "ready_to_eat",
    });

    const result = auditSingleFood(dirty);
    expect(result.verdict).toBe("MANUAL_REVIEW");
    expect(result.issues.map((i) => i.code)).toContain("MACRO_CALORIE_MISMATCH");
  });

  it("blocks fake zero-calorie cooking oil and spray oil", () => {
    const dirty = makeFood({
      name: "零卡橄榄喷雾油",
      category: "食物配料",
      kcalPer100g: 0,
      proteinPer100g: 0,
      carbsPer100g: 0,
      fatPer100g: 0,
      weightBasis: "ready_to_eat",
    });

    const result = auditSingleFood(dirty);
    expect(result.verdict).toBe("AUTO_FIX");
    expect(result.issues.map((i) => i.code)).toContain("FAKE_ZERO_OIL");
    expect(result.suggestedFix?.kcalPer100g).toBe(899);
    expect(result.suggestedFix?.fatPer100g).toBe(99.9);
  });

  it("detects cooked rice nutrition mislabeled as raw rice", () => {
    const dirty = makeFood({
      name: "东北大米",
      category: "主食",
      kcalPer100g: 116,
      proteinPer100g: 2.6,
      carbsPer100g: 25.9,
      fatPer100g: 0.3,
      weightBasis: "raw",
    });

    const result = auditSingleFood(dirty);
    expect(result.verdict).toBe("AUTO_FIX");
    expect(result.issues.map((i) => i.code)).toContain("COOKED_DATA_IN_RAW_STAPLE");
    expect(result.suggestedFix?.kcalPer100g).toBe(346);
  });

  it("detects dehydrated cooked meat data (protein > 27g) used as raw meat", () => {
    const dirty = makeFood({
      name: "鸡胸肉",
      category: "肉类",
      kcalPer100g: 165,
      proteinPer100g: 31.02,
      carbsPer100g: 0,
      fatPer100g: 3.57,
      weightBasis: "raw",
    });

    const result = auditSingleFood(dirty);
    expect(result.issues.map((i) => i.code)).toContain("DEHYDRATED_COOKED_MEAT_IN_RAW");
    expect(result.suggestedFix?.kcalPer100g).toBe(116);
    expect(result.suggestedFix?.proteinPer100g).toBe(23.5);
  });

  it("catches pork belly/average data masquerading as pork tenderloin", () => {
    const dirty = makeFood({
      name: "猪里脊",
      category: "肉类",
      kcalPer100g: 395,
      proteinPer100g: 13.2,
      carbsPer100g: 2.4,
      fatPer100g: 37.0,
      weightBasis: "raw",
    });

    const result = auditSingleFood(dirty);
    expect(result.verdict).toBe("AUTO_FIX");
    expect(result.issues.map((i) => i.code)).toContain("CN_BENCHMARK_DEVIATION");
    expect(result.suggestedFix?.kcalPer100g).toBe(144);
    expect(result.suggestedFix?.fatPer100g).toBe(7.0);
  });

  it("catches beibei pumpkin misusing regular water pumpkin and ambiguous pumpkin/noodle/tofu names", () => {
    const beibeiWrong = auditSingleFood(
      makeFood({
        name: "贝贝南瓜",
        category: "蔬菜",
        kcalPer100g: 24,
        proteinPer100g: 0.7,
        carbsPer100g: 5.3,
        fatPer100g: 0.1,
        weightBasis: "raw",
      }),
    );
    expect(beibeiWrong.issues.map((i) => i.code)).toContain("CN_BENCHMARK_DEVIATION");
    expect(beibeiWrong.suggestedFix?.kcalPer100g).toBe(90);

    const genericPumpkin = auditSingleFood(
      makeFood({
        name: "南瓜",
        category: "蔬菜",
        kcalPer100g: 26,
        proteinPer100g: 1.0,
        carbsPer100g: 5.5,
        fatPer100g: 0.1,
        weightBasis: "raw",
      }),
    );
    expect(genericPumpkin.issues.map((i) => i.code)).toContain("AMBIGUOUS_VARIETY_OR_CUT");

    const genericNoodle = auditSingleFood(
      makeFood({
        name: "面条",
        category: "主食",
        kcalPer100g: 285,
        proteinPer100g: 8.5,
        carbsPer100g: 60,
        fatPer100g: 1.2,
        weightBasis: "raw",
      }),
    );
    expect(genericNoodle.issues.map((i) => i.code)).toContain("AMBIGUOUS_VARIETY_OR_CUT");

    const genericTofu = auditSingleFood(
      makeFood({
        name: "豆腐",
        category: "豆类",
        kcalPer100g: 81,
        proteinPer100g: 8.1,
        carbsPer100g: 4.2,
        fatPer100g: 3.7,
        weightBasis: "raw",
      }),
    );
    expect(genericTofu.issues.map((i) => i.code)).toContain("AMBIGUOUS_VARIETY_OR_CUT");
  });

  it("catches skin-on chicken thigh values applied to skinless chicken thigh and water-injected meat", () => {
    const thighSkinOn = auditSingleFood(
      makeFood({
        name: "去皮鸡腿肉",
        category: "肉类",
        kcalPer100g: 205,
        proteinPer100g: 17.5,
        carbsPer100g: 0,
        fatPer100g: 14.0,
        weightBasis: "raw",
      }),
    );
    expect(thighSkinOn.issues.map((i) => i.code)).toContain("CN_BENCHMARK_DEVIATION");
    expect(thighSkinOn.suggestedFix?.fatPer100g).toBe(6.2);

    const marinatedChicken = auditSingleFood(
      makeFood({
        name: "黑椒腌制鸡胸肉",
        category: "肉类",
        kcalPer100g: 108,
        proteinPer100g: 15.5,
        carbsPer100g: 6.2,
        fatPer100g: 2.3,
        weightBasis: "raw",
      }),
    );
    expect(marinatedChicken.issues.map((i) => i.code)).toContain("SUSPECTED_WATER_INJECTED_MEAT");
  });

  it("catches invalid/NaN/negative fields and detects duplicate groups with reference counts", () => {
    const broken = auditSingleFood(
      makeFood({
        name: "异常字段食物",
        kcalPer100g: Number.NaN,
        proteinPer100g: -2,
        carbsPer100g: 10,
        fatPer100g: 0,
      }),
    );
    expect(broken.verdict).toBe("MANUAL_REVIEW");
    expect(broken.issues.map((i) => i.code)).toContain("INVALID_OR_MISSING_FIELD");

    const catalogReport = auditFoodCatalog([
      ...GLOBAL_CORE_FOODS,
      makeFood({
        id: "u-1",
        name: "鸡蛋（去壳全蛋，生）（USDA）",
        category: "肉类",
        kcalPer100g: 143,
        proteinPer100g: 12.6,
        carbsPer100g: 0.72,
        fatPer100g: 9.51,
        weightBasis: "raw",
        referenceCount: 5,
      }),
      makeFood({
        id: "u-2",
        name: "水煮蛋",
        category: "肉类",
        kcalPer100g: 155,
        proteinPer100g: 12.6,
        carbsPer100g: 1.12,
        fatPer100g: 10.6,
        weightBasis: "cooked",
        referenceCount: 2,
      }),
    ]);

    expect(catalogReport.duplicateGroups.length).toBe(1);
    expect(catalogReport.duplicateGroups[0].canonicalKey).toBe("鸡蛋");
    expect(catalogReport.duplicateGroups[0].recommendedKeepId).toBe("cn-egg-whole-raw");

    const stirFryAndArchivedReport = auditFoodCatalog([
      ...GLOBAL_CORE_FOODS,
      makeFood({
        id: "u-stirfry-cabbage",
        name: "炒包菜",
        category: "蔬菜",
        kcalPer100g: 47.6,
        proteinPer100g: 1.8,
        carbsPer100g: 4.7,
        fatPer100g: 2.4,
        weightBasis: "cooked",
      }),
      makeFood({
        id: "u-raw-cabbage",
        name: "包菜（生）（USDA）",
        category: "蔬菜",
        kcalPer100g: 25,
        proteinPer100g: 1.28,
        carbsPer100g: 3.3,
        fatPer100g: 0.1,
        weightBasis: "raw",
      }),
      makeFood({
        id: "u-archived-cabbage",
        name: "包菜（水煮沥水，无盐）（USDA）",
        category: "蔬菜",
        kcalPer100g: 23,
        proteinPer100g: 1.27,
        carbsPer100g: 3.61,
        fatPer100g: 0.06,
        weightBasis: "cooked",
        archivedAt: "2026-12-11T03:55:00.000Z",
      }),
    ]);
    expect(stirFryAndArchivedReport.duplicateGroups.length).toBe(0);
  });

  it("accounts for +2*fiber in high-fiber foods and evaluates form macros cleanly", () => {
    const avocado = auditSingleFood(
      makeFood({
        name: "牛油果",
        category: "水果",
        kcalPer100g: 160,
        proteinPer100g: 2.0,
        carbsPer100g: 1.83,
        fatPer100g: 14.66,
        fiberPer100g: 6.7,
        weightBasis: "raw",
      }),
    );
    expect(avocado.verdict).toBe("PASS");

    const formKj = evaluateFormMacros({
      name: "全麦吐司",
      kcalPer100g: 1030,
      proteinPer100g: 9.5,
      carbsPer100g: 44,
      fatPer100g: 3.5,
    });
    expect(formKj.status).toBe("warning");
    expect(formKj.reasonCode).toBe("KJ_SUSPECTED");
    expect(formKj.suggestedKcalFromKj).toBeCloseTo(246.2, 1);

    const formOk = evaluateFormMacros({
      name: "鲜切鸡胸肉",
      kcalPer100g: 116,
      proteinPer100g: 23.5,
      carbsPer100g: 0.6,
      fatPer100g: 2.2,
    });
    expect(formOk.status).toBe("ok");
  });
});
