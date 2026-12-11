import { GLOBAL_CORE_FOODS, type CatalogFoodItem, type FoodWeightBasis } from "./globalFoods";

export type AuditIssueCode =
  | "KJ_ENTERED_AS_KCAL"
  | "MACRO_CALORIE_MISMATCH"
  | "FAKE_ZERO_OIL"
  | "COOKED_DATA_IN_RAW_STAPLE"
  | "DEHYDRATED_COOKED_MEAT_IN_RAW"
  | "MISSING_WEIGHT_BASIS"
  | "WEIGHT_BASIS_NAME_CONFLICT"
  | "CN_BENCHMARK_DEVIATION"
  | "AMBIGUOUS_VARIETY_OR_CUT"
  | "SUSPECTED_WATER_INJECTED_MEAT"
  | "INVALID_OR_MISSING_FIELD"
  | "DUPLICATE_OR_SYNONYM_FOOD";

export type AuditVerdict = "PASS" | "AUTO_FIX" | "MANUAL_REVIEW";

export interface AuditSuggestedFix {
  kcalPer100g?: number;
  proteinPer100g?: number;
  carbsPer100g?: number;
  fatPer100g?: number;
  weightBasis?: FoodWeightBasis;
  label: string;
}

export interface AuditIssue {
  code: AuditIssueCode;
  severity: "error" | "warning";
  title: string;
  detail: string;
  autoFixable: boolean;
}

export interface FoodAuditResult {
  foodId: string;
  foodName: string;
  category: string;
  source: CatalogFoodItem["source"];
  archived: boolean;
  referenceCount: number;
  current: {
    kcalPer100g: number;
    proteinPer100g: number;
    carbsPer100g: number;
    fatPer100g: number;
    fiberPer100g: number | null;
    weightBasis: string;
  };
  expectedKcal: number;
  expectedKcalWithFiber: number | null;
  verdict: AuditVerdict;
  issues: AuditIssue[];
  suggestedFix: AuditSuggestedFix | null;
  duplicateGroupKey: string | null;
}

export interface DuplicateFoodGroup {
  canonicalKey: string;
  items: Array<{
    id: string;
    name: string;
    source: CatalogFoodItem["source"];
    weightBasis: string;
    kcalPer100g: number;
    archived: boolean;
    referenceCount: number;
  }>;
  recommendedKeepId: string;
}

export interface CatalogAuditReport {
  generatedAt: string;
  summary: {
    total: number;
    activeTotal: number;
    passCount: number;
    autoFixCount: number;
    manualReviewCount: number;
    duplicateGroupCount: number;
  };
  results: FoodAuditResult[];
  duplicateGroups: DuplicateFoodGroup[];
}

export interface FormMacroEvaluation {
  expectedKcal: number;
  expectedKcalWithFiber: number | null;
  deviationPct: number;
  status: "idle" | "ok" | "warning";
  reasonCode: "OK" | "KJ_SUSPECTED" | "SERVING_MISMATCH" | "FIBER_OR_POLYOL" | "FAKE_ZERO_OIL" | "MACRO_GAP";
  message: string;
  suggestedKcalFromKj: number | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function findGlobalCore(id: string): CatalogFoodItem {
  const found = GLOBAL_CORE_FOODS.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Missing global core food: ${id}`);
  }
  return found;
}

const PURE_OIL_REGEX =
  /(食用油|喷雾油|橄榄油|菜籽油|花生油|玉米油|葵花籽油|大豆油|调和油|山茶油|茶油|椰子油|亚麻籽油|核桃油|芝麻油|香油|黄油|猪油|牛油(?!果)|色拉油|棕榈油|紫苏油|鱼油|纯油)/;
const NON_OIL_EXCLUSION_REGEX = /(油麦菜|牛油果|油菜|酱油|蚝油|油条|油饼|油豆腐|油面筋|油桃|油柑|奶油|鸡油菌|油焖|油浸|辣椒油|黄油渣|黄油曲奇|黄油面包)/;
const ZERO_CAL_EXEMPT_REGEX = /(无糖|零卡|0卡|代糖|赤藓糖醇|罗汉果|肌酸|黑咖啡|美式咖啡|矿泉水|纯净水|茶水|乌龙茶|绿茶|气泡水)/;
const COOKED_OR_RTE_NAME_REGEX =
  /(熟|水煮|煮熟|炖|烤|煎|炒|蒸|卤|酱|盐水|白灼|红烧|焖|炸|熏|米饭|粥|馒头|花卷|包子|饺子|面包|吐司|欧包|法棍|月饼|饼|纯牛奶|酸奶|豆浆|奶酪|干粉|蛋白粉|麦片（干品|成品|即食|开袋|鲜湿|切面|湿面|汤)/;
const EXPLICIT_RAW_NAME_REGEX = /(（生|生）|生肉|鲜切|生鲜|生全蛋|未烹调|未煮|（干）|干品|（生\/干）)/;
const EXPLICIT_COOKED_NAME_REGEX = /(水煮|煮熟|炖熟|烤熟|煎熟|干热烹调|炒|蒸|卤|白灼|红烧|焖|熟）|熟肉|米饭|燕麦粥)/;

const STAPLE_RAW_NAMES: Array<{ pattern: RegExp; coreId: string; label: string }> = [
  { pattern: /(糙米|五色糙米|黑米|紫米)/, coreId: "cn-brown-rice-raw", label: "糙米（生）" },
  { pattern: /(大米|粳米|籼米|白米|东北米|丝苗米)/, coreId: "cn-rice-white-raw", label: "大米/粳米（生）" },
  { pattern: /(燕麦片|纯燕麦|燕麦(?!粥|奶|露))/, coreId: "cn-oats-raw", label: "纯燕麦片（生）" },
  { pattern: /(挂面|龙须面|干切面|意面|通心粉)/, coreId: "cn-dried-noodle-raw", label: "干挂面（生）" },
];

const MEAT_RAW_NAMES: Array<{ pattern: RegExp; coreId: string }> = [
  { pattern: /(鸡胸|鸡脯)/, coreId: "cn-chicken-breast-raw" },
  { pattern: /鸡腿/, coreId: "cn-chicken-thigh-skinless-raw" },
  { pattern: /(猪里脊|猪通脊)/, coreId: "cn-pork-tenderloin-raw" },
  { pattern: /(牛腱|牛展)/, coreId: "cn-beef-shank-raw" },
  { pattern: /(牛霖|牛后腿|瘦牛肉|牛肉(?!末|丸|干|干巴))/, coreId: "cn-beef-round-raw" },
  { pattern: /(虾仁|鲜虾|基围虾|对虾|青虾)/, coreId: "cn-shrimp-raw" },
  { pattern: /三文鱼/, coreId: "cn-salmon-raw" },
  { pattern: /鲈鱼/, coreId: "cn-sea-bass-raw" },
];

const RTE_HINT_REGEX =
  /(面包|吐司|法棍|欧包|月饼|饼干|麦片（干品|牛奶|酸奶|奶酪|干酪|蛋白粉|豆浆粉|可可粉|肌酸|鱼油|食用油|橄榄油|坚果|巴旦木|核桃|腰果|开心果|卤牛腱|盐水牛腱|酱牛肉|即食|开袋)/;
const RAW_HINT_REGEX =
  /(鸡胸|鸡腿|猪里脊|牛腱|牛霖|牛排|虾仁|三文鱼|鲈鱼|鸡蛋|蛋白|青尖椒|尖椒|姬松茸|香菇|蘑菇|口蘑|油麦菜|西兰花|菠菜|包菜|芦笋|彩椒|甜椒|胡萝卜|番茄|西红柿|黄瓜|南瓜|土豆|马铃薯|红薯|玉米|大米|粳米|糙米|燕麦|挂面|切面|豆腐|腐竹|千张|苹果|香蕉|蓝莓|牛油果|水蜜桃|蜜瓜|莓果)/;

const ISSUE_LABELS: Record<AuditIssueCode, string> = {
  KJ_ENTERED_AS_KCAL: "千焦误填为大卡",
  MACRO_CALORIE_MISMATCH: "宏量与热量失配",
  FAKE_ZERO_OIL: "伪零卡油脂",
  COOKED_DATA_IN_RAW_STAPLE: "主食误用熟重",
  DEHYDRATED_COOKED_MEAT_IN_RAW: "肉类误用脱水熟重",
  MISSING_WEIGHT_BASIS: "缺失生熟/即食基准",
  WEIGHT_BASIS_NAME_CONFLICT: "名称与生熟标注冲突",
  CN_BENCHMARK_DEVIATION: "偏离中国第6版生重基准",
  AMBIGUOUS_VARIETY_OR_CUT: "品种/部位歧义",
  SUSPECTED_WATER_INJECTED_MEAT: "疑似保水调理腌制肉",
  INVALID_OR_MISSING_FIELD: "字段残缺或越界",
  DUPLICATE_OR_SYNONYM_FOOD: "同名或近义重复",
};

export function getIssueLabel(code: AuditIssueCode): string {
  return ISSUE_LABELS[code];
}

export function normalizeCanonicalFoodKey(name: string): string {
  let cleaned = name.normalize("NFKC").toLowerCase();
  cleaned = cleaned
    .replace(/[（(][^）)]*(usda|参考|副本|标签|未强化|去壳|去皮|含皮|无盐|全蛋|去骨|沥水|干热烹调|常规|干|生\/干|生|熟)[^）)]*[）)]/gi, "")
    .replace(/(水煮蛋|煮鸡蛋|蒸蛋|荷包蛋|茶叶蛋)/g, "鸡蛋")
    .replace(/(去皮去骨|去皮|去壳|鲜切|水煮|清蒸|炒|炖|卤|盐水|解冻鲜|长粒|普通中国|普通|纯|原味|新鲜|大西洋养殖)/g, "")
    .replace(/[\s\[\]［］()（）·,，、:：\-—]/g, "");

  const synonymReplacements: Array<[RegExp, string]> = [
    [/马铃薯|洋芋/g, "土豆"],
    [/西红柿/g, "番茄"],
    [/圆白菜|卷心菜|甘蓝/g, "包菜"],
    [/白瓜子|南瓜子/g, "南瓜子"],
    [/鸡胸脯肉|鸡脯肉|鸡胸肉/g, "鸡胸肉"],
    [/鸡腿肉/g, "鸡腿肉"],
    [/白米|粳米|籼米/g, "大米"],
    [/牛展/g, "牛腱"],
    [/扁桃仁/g, "巴旦木"],
    [/口蘑/g, "白蘑菇"],
    [/百叶/g, "千张"],
    [/甜椒/g, "彩椒"],
  ];
  for (const [pattern, target] of synonymReplacements) {
    cleaned = cleaned.replace(pattern, target);
  }
  return cleaned || name.trim().toLowerCase();
}

function applyCoreSuggestion(core: CatalogFoodItem, prefix: string): AuditSuggestedFix {
  return {
    kcalPer100g: core.kcalPer100g,
    proteinPer100g: core.proteinPer100g,
    carbsPer100g: core.carbsPer100g,
    fatPer100g: core.fatPer100g,
    weightBasis: core.weightBasis as FoodWeightBasis,
    label: `${prefix}：${core.name}（${core.kcalPer100g} kcal | P ${core.proteinPer100g} / C ${core.carbsPer100g} / F ${core.fatPer100g}，${core.weightBasis}）`,
  };
}

function inferWeightBasisFromName(name: string, category: string): FoodWeightBasis | null {
  if (RTE_HINT_REGEX.test(name) || category === "乳制品" || category === "补剂" || category === "坚果") {
    return "ready_to_eat";
  }
  if (EXPLICIT_COOKED_NAME_REGEX.test(name)) {
    return "cooked";
  }
  if (RAW_HINT_REGEX.test(name)) {
    return "raw";
  }
  return null;
}

export function auditSingleFood(food: CatalogFoodItem): FoodAuditResult {
  const issues: AuditIssue[] = [];
  let suggestedFix: AuditSuggestedFix | null = null;

  const kcal = Number(food.kcalPer100g);
  const protein = Number(food.proteinPer100g);
  const carbs = Number(food.carbsPer100g);
  const fat = Number(food.fatPer100g);
  const fiber = food.fiberPer100g != null ? Number(food.fiberPer100g) : null;
  const weightBasis = String(food.weightBasis ?? "none");
  const name = food.name.trim();

  const hasInvalidNumbers =
    !Number.isFinite(kcal) ||
    !Number.isFinite(protein) ||
    !Number.isFinite(carbs) ||
    !Number.isFinite(fat) ||
    kcal < 0 ||
    protein < 0 ||
    carbs < 0 ||
    fat < 0 ||
    (fiber != null && (!Number.isFinite(fiber) || fiber < 0));

  if (hasInvalidNumbers || !name) {
    issues.push({
      code: "INVALID_OR_MISSING_FIELD",
      severity: "error",
      title: "存在缺失、NaN 或负数营养字段",
      detail: "热量或宏量字段包含无效值或负数，无法安全参与配餐计算。",
      autoFixable: false,
    });
  }

  const safeP = Number.isFinite(protein) ? Math.max(0, protein) : 0;
  const safeC = Number.isFinite(carbs) ? Math.max(0, carbs) : 0;
  const safeF = Number.isFinite(fat) ? Math.max(0, fat) : 0;
  const safeKcal = Number.isFinite(kcal) ? Math.max(0, kcal) : 0;
  const safeFiber = fiber != null && Number.isFinite(fiber) ? Math.max(0, fiber) : null;

  const expectedKcal = round1(4 * safeP + 4 * safeC + 9 * safeF);
  const expectedKcalWithFiber = safeFiber != null && safeFiber > 0 ? round1(expectedKcal + 2 * safeFiber) : null;

  const isPureOil = PURE_OIL_REGEX.test(name) && !NON_OIL_EXCLUSION_REGEX.test(name);
  const isZeroCalFood = (safeKcal <= 5 && expectedKcal <= 5) || (ZERO_CAL_EXEMPT_REGEX.test(name) && safeKcal <= 10);

  const ratioBaseForKj = !hasInvalidNumbers && !isPureOil && !isZeroCalFood && expectedKcal >= 10 ? safeKcal / expectedKcal : 0;
  const ratioFiberForKj =
    !hasInvalidNumbers && !isPureOil && !isZeroCalFood && expectedKcalWithFiber && expectedKcalWithFiber >= 10
      ? safeKcal / expectedKcalWithFiber
      : 0;
  const matchesKjConversion =
    ((ratioBaseForKj >= 3.85 && ratioBaseForKj <= 4.45) || (ratioFiberForKj >= 3.85 && ratioFiberForKj <= 4.45)) &&
    safeKcal / 4.184 <= 950;

  if (!hasInvalidNumbers && name) {
    if (protein + carbs + fat > 105 || (kcal > 950 && !matchesKjConversion)) {
      issues.push({
        code: "INVALID_OR_MISSING_FIELD",
        severity: "error",
        title: "每 100g 营养素总量或热量越界",
        detail: `P+C+F=${round1(protein + carbs + fat)}g（上限 105g），热量=${round1(kcal)} kcal（纯油上限 ~900 kcal）。`,
        autoFixable: false,
      });
    }
    if (
      food.carbohydrateBasis === "total_including_fiber" &&
      fiber != null &&
      food.sourceCarbsPer100g != null &&
      fiber > Number(food.sourceCarbsPer100g)
    ) {
      issues.push({
        code: "INVALID_OR_MISSING_FIELD",
        severity: "error",
        title: "膳食纤维大于来源总碳水",
        detail: `纤维 ${fiber}g > 来源碳水 ${food.sourceCarbsPer100g}g，违反碳水扣减守恒。`,
        autoFixable: false,
      });
    }
  }

  // 1. 伪零卡油脂拦截
  if (!hasInvalidNumbers && isPureOil && safeKcal < 800) {
    issues.push({
      code: "FAKE_ZERO_OIL",
      severity: "error",
      title: "伪零卡油脂拦截",
      detail: `名称包含纯油脂特征，但记录热量仅 ${safeKcal} kcal/100g（纯脂每 100g 应为 884~900 kcal）。`,
      autoFixable: true,
    });
    const oilCore = findGlobalCore("cn-cooking-oil-rte");
    suggestedFix = {
      kcalPer100g: oilCore.kcalPer100g,
      proteinPer100g: oilCore.proteinPer100g,
      carbsPer100g: oilCore.carbsPer100g,
      fatPer100g: oilCore.fatPer100g,
      weightBasis: "ready_to_eat",
      label: `修正为纯食用油基准：${oilCore.kcalPer100g} kcal / F ${oilCore.fatPer100g}g`,
    };
  }

  // 2. Atwater 千焦 (kJ) 误填与失配检测
  let detectedKj = false;
  if (!hasInvalidNumbers && !isPureOil && !isZeroCalFood) {
    const ratioBase = expectedKcal >= 10 ? safeKcal / expectedKcal : 0;
    const ratioWithFiber = expectedKcalWithFiber && expectedKcalWithFiber >= 10 ? safeKcal / expectedKcalWithFiber : 0;
    const isKjRatio =
      (ratioBase >= 3.85 && ratioBase <= 4.45) || (ratioWithFiber >= 3.85 && ratioWithFiber <= 4.45);

    if (isKjRatio) {
      detectedKj = true;
      const fixedKcal = round1(safeKcal / 4.184);
      issues.push({
        code: "KJ_ENTERED_AS_KCAL",
        severity: "error",
        title: "疑似将国标千焦 (kJ) 直接填成大卡",
        detail: `记录热量 ${safeKcal} 为理论大卡 ${expectedKcal} 的 ${round1(ratioBase || ratioWithFiber)} 倍，符合 GB 28050 kJ 换算比（4.184）。`,
        autoFixable: true,
      });
      suggestedFix ??= {
        kcalPer100g: fixedKcal,
        label: `按 ÷ 4.184 修正为 ${fixedKcal} kcal/100g`,
      };
    } else {
      const diffBase = Math.abs(safeKcal - expectedKcal) / Math.max(expectedKcal, 1);
      const diffFiber =
        expectedKcalWithFiber != null
          ? Math.abs(safeKcal - expectedKcalWithFiber) / Math.max(expectedKcalWithFiber, 1)
          : diffBase;
      const minDiff = Math.min(diffBase, diffFiber);
      const absGap = Math.min(
        Math.abs(safeKcal - expectedKcal),
        expectedKcalWithFiber != null ? Math.abs(safeKcal - expectedKcalWithFiber) : Math.abs(safeKcal - expectedKcal),
      );

      if (minDiff > 0.15 && absGap > 5) {
        issues.push({
          code: "MACRO_CALORIE_MISMATCH",
          severity: "warning",
          title: "热量与三大营养素 4P+4C+9F 失配",
          detail: `记录热量 ${safeKcal} kcal，宏量理论值 ${expectedKcal} kcal${expectedKcalWithFiber ? `（含纤维 ${expectedKcalWithFiber} kcal）` : ""}，偏差 ${Math.round(minDiff * 100)}%。请核对是否把“每份 30g”热量与“每 100g”营养素混填。`,
          autoFixable: false,
        });
      }
    }
  }

  // 3. 生重 vs 熟重 vs 即食强制校验
  if (!hasInvalidNumbers) {
    // 3a. 基础主食熟重冒充生重
    for (const staple of STAPLE_RAW_NAMES) {
      if (
        staple.pattern.test(name) &&
        !COOKED_OR_RTE_NAME_REGEX.test(name) &&
        weightBasis !== "cooked"
      ) {
        if (safeKcal < 220 || safeC < 45) {
          const core = findGlobalCore(staple.coreId);
          issues.push({
            code: "COOKED_DATA_IN_RAW_STAPLE",
            severity: "error",
            title: "基础主食误用了熟重数值",
            detail: `名称未标“熟/米饭/粥”，但每 100g 仅 ${safeKcal} kcal / 碳水 ${safeC}g（生重干品通常 > 330 kcal 且碳水 > 60g）。`,
            autoFixable: true,
          });
          suggestedFix ??= applyCoreSuggestion(core, "切换为中国生重标准");
        }
        break;
      }
    }

    // 3b. 生鲜肉类脱水熟重误用（蛋白质 > 27g）
    const matchedMeat = MEAT_RAW_NAMES.find((item) => item.pattern.test(name));
    if (matchedMeat && safeP > 27) {
      const isMarkedCookedOrRte =
        EXPLICIT_COOKED_NAME_REGEX.test(name) ||
        /(卤|酱|盐水|干|肉松|肉脯|即食)/.test(name);
      if (!isMarkedCookedOrRte || weightBasis === "raw" || weightBasis === "none") {
        const core = findGlobalCore(matchedMeat.coreId);
        issues.push({
          code: "DEHYDRATED_COOKED_MEAT_IN_RAW",
          severity: "error",
          title: "疑似误用脱水熟肉数据（P > 27g）",
          detail: `当前蛋白 ${safeP}g/100g（且称重基准为 ${weightBasis}），生鲜净肉蛋白通常为 18.5~24.5g；请切换为生重净肉或显式标为熟重/即食。`,
          autoFixable: weightBasis !== "cooked" || !isMarkedCookedOrRte,
        });
        suggestedFix ??= applyCoreSuggestion(core, "切换为中国净生重标准");
      }
    }

    // 3c. weightBasis 缺失或冲突
    if (weightBasis === "none" || !["raw", "cooked", "ready_to_eat"].includes(weightBasis)) {
      const inferred = inferWeightBasisFromName(name, food.category);
      issues.push({
        code: "MISSING_WEIGHT_BASIS",
        severity: "warning",
        title: "缺少生重/熟重/开袋即食基准标注",
        detail: inferred
          ? `当前为“未标注 (${weightBasis})”，根据名称建议标为「${inferred === "raw" ? "生重净肉" : inferred === "ready_to_eat" ? "开袋即食" : "熟重"}」。`
          : "当前为“未标注”，请明确是生重、熟重还是开袋即食。",
        autoFixable: inferred != null,
      });
      if (inferred && !suggestedFix) {
        suggestedFix = {
          weightBasis: inferred,
          label: `补全称重基准为「${inferred === "raw" ? "生重净肉" : inferred === "ready_to_eat" ? "开袋即食" : "熟重"}」`,
        };
      }
    } else if (EXPLICIT_RAW_NAME_REGEX.test(name) && weightBasis === "cooked") {
      issues.push({
        code: "WEIGHT_BASIS_NAME_CONFLICT",
        severity: "error",
        title: "名称标注生重但 weightBasis 为 cooked",
        detail: "食物名称包含“生/干/未烹调”，但称重基准标记为 cooked，会导致生熟换算颠倒。",
        autoFixable: true,
      });
      suggestedFix ??= { weightBasis: "raw", label: "修正 weightBasis 为 raw（生重）" };
    } else if (EXPLICIT_COOKED_NAME_REGEX.test(name) && weightBasis === "raw" && !/鲜切|干|（生/.test(name)) {
      issues.push({
        code: "WEIGHT_BASIS_NAME_CONFLICT",
        severity: "error",
        title: "名称标注熟制但 weightBasis 为 raw",
        detail: "食物名称包含熟制烹调描述，但称重基准标记为 raw。",
        autoFixable: true,
      });
      suggestedFix ??= { weightBasis: "cooked", label: "修正 weightBasis 为 cooked（熟重）" };
    }
  }

  // 4. 《中国食物成分表（第6版）》本土生鲜基准区间校对
  if (!hasInvalidNumbers && !detectedKj) {
    // 4.1 大米/粳米/籼米（生）
    if (
      /(大米|粳米|籼米|白米)/.test(name) &&
      !/(糙米|杂粮|米饭|粥|米粉|年糕|淀粉|月饼)/.test(name) &&
      weightBasis !== "cooked"
    ) {
      if (safeKcal < 340 || safeKcal > 355 || safeP < 7.2 || safeP > 8.5 || safeC < 75 || safeC > 79.5) {
        const core = findGlobalCore("cn-rice-white-raw");
        issues.push({
          code: "CN_BENCHMARK_DEVIATION",
          severity: "warning",
          title: "偏离中国粳米/大米（生）基准",
          detail: `中国第6版基准为 345~350 kcal / P 7.4~8.0g / C 77~78g / F 0.6~0.9g；当前为 ${safeKcal} kcal / P ${safeP}g / C ${safeC}g / F ${safeF}g。`,
          autoFixable: true,
        });
        suggestedFix ??= applyCoreSuggestion(core, "对齐中国粳米生重基准");
      }
    }

    // 4.2 纯燕麦片（生）
    if (
      /燕麦/.test(name) &&
      !/(粥|奶|露|棒|金味|脆|饼)/.test(name) &&
      weightBasis !== "cooked"
    ) {
      if (safeKcal < 360 || safeKcal > 382 || safeP < 11.5 || safeP > 15.5 || safeC < 60 || safeC > 68 || safeF < 5.5 || safeF > 8.2) {
        const core = findGlobalCore("cn-oats-raw");
        issues.push({
          code: "CN_BENCHMARK_DEVIATION",
          severity: "warning",
          title: "偏离纯燕麦片（生）基准",
          detail: `中国纯燕麦片生重基准为 365~380 kcal / P 12~15g / C 60~67g / F 6.5~7.5g；当前为 ${safeKcal} kcal / P ${safeP}g / C ${safeC}g / F ${safeF}g。`,
          autoFixable: false,
        });
      }
    }

    // 4.3 面条细分：仅写“面条”提示区分干挂面 (~348) vs 鲜湿切面 (~280)
    if (
      /面条|切面|挂面/.test(name) &&
      !/(挂面|龙须面|鲜切|湿面|鲜湿|鸡蛋面|水煮|熟)/.test(name)
    ) {
      issues.push({
        code: "AMBIGUOUS_VARIETY_OR_CUT",
        severity: "warning",
        title: "“面条”未区分干挂面与鲜湿切面",
        detail: "干挂面（~348 kcal, C ~74g）与中式鲜湿切面（~283 kcal, C ~59.5g）每 100g 碳水相差 15g，请明确命名区分。",
        autoFixable: false,
      });
    }

    // 4.4 南瓜细分：贝贝南瓜 (85~95 kcal, C 19~21g) vs 普通水南瓜 (22~26 kcal, C ~5.3g)
    if (/南瓜/.test(name) && !/(南瓜子|子仁|瓜子)/.test(name)) {
      if (!/(贝贝|板栗|水南瓜|老南瓜|普通)/.test(name)) {
        issues.push({
          code: "AMBIGUOUS_VARIETY_OR_CUT",
          severity: "error",
          title: "“南瓜”未区分贝贝南瓜与普通水南瓜（4倍碳水差）",
          detail: "贝贝南瓜生净肉约 85~95 kcal（C 19~21g），而普通中国水南瓜仅 22~26 kcal（C ~5.3g）；笼统叫“南瓜”极易造成 4 倍碳水误差。",
          autoFixable: false,
        });
      } else if (/贝贝|板栗/.test(name) && weightBasis !== "cooked") {
        if (safeKcal < 80 || safeKcal > 105 || safeC < 17 || safeC > 24) {
          const core = findGlobalCore("cn-beibei-pumpkin-raw");
          issues.push({
            code: "CN_BENCHMARK_DEVIATION",
            severity: "warning",
            title: "贝贝南瓜热量/碳水偏离基准（疑似误用了老南瓜）",
            detail: `贝贝南瓜生净肉基准为 85~95 kcal / C 19~21g；当前仅 ${safeKcal} kcal / C ${safeC}g。`,
            autoFixable: true,
          });
          suggestedFix ??= applyCoreSuggestion(core, "修正为贝贝南瓜生净肉基准");
        }
      }
    }

    // 4.5 土豆（去皮生）
    if (/(土豆|马铃薯)/.test(name) && !/(淀粉|脱水|水煮|熟|泥|粉)/.test(name) && weightBasis !== "cooked") {
      if (safeKcal < 73 || safeKcal > 89 || safeC < 16 || safeC > 19 || safeP < 1.8 || safeP > 3.0) {
        const core = findGlobalCore("cn-potato-raw");
        issues.push({
          code: "CN_BENCHMARK_DEVIATION",
          severity: "warning",
          title: "偏离土豆（去皮生）基准",
          detail: `中国第6版去皮生土豆基准为 ~81 kcal / P 2.0~2.6g / C 17.2~17.8g / F 0.2g；当前为 ${safeKcal} kcal / C ${safeC}g。`,
          autoFixable: true,
        });
        suggestedFix ??= applyCoreSuggestion(core, "对齐中国去皮生土豆基准");
      }
    }

    // 4.6 鸡胸肉 & 商超保水调理肉检测
    if (/(鸡胸|鸡脯)/.test(name) && !/(水煮|炖熟|烤熟|熟）|熟|肉松)/.test(name)) {
      if (safeP < 18 || safeC > 3) {
        issues.push({
          code: "SUSPECTED_WATER_INJECTED_MEAT",
          severity: "warning",
          title: "疑似商超保水调理腌制肉（蛋白偏低或含添加糖/淀粉）",
          detail: `鲜切鸡胸肉蛋白应为 21.5~24.0g 且碳水 <= 1g；当前蛋白 ${safeP}g / 碳水 ${safeC}g，请核对包装配料表是否含磷酸盐保水/淀粉/糖腌制。`,
          autoFixable: false,
        });
      } else if (weightBasis === "cooked") {
        const core = findGlobalCore("cn-chicken-breast-raw");
        issues.push({
          code: "CN_BENCHMARK_DEVIATION",
          severity: "warning",
          title: "当前为熟鸡胸数据，生重称量体系建议切换生重基准",
          detail: `中国生重基准为 115~133 kcal / P 21.5~24g；当前为 ${safeKcal} kcal / P ${safeP}g（cooked）。`,
          autoFixable: false,
        });
        suggestedFix ??= applyCoreSuggestion(core, "切换为鲜切鸡胸肉生重基准");
      }
    }

    // 4.7 去皮去骨鸡腿肉（生）严禁混用带皮鸡腿
    if (/鸡腿/.test(name) && !/(菇|水煮|炖熟|烤熟|熟）|炸)/.test(name)) {
      if (!/(去皮|带皮)/.test(name)) {
        issues.push({
          code: "AMBIGUOUS_VARIETY_OR_CUT",
          severity: "warning",
          title: "“鸡腿”未注明去皮还是带皮",
          detail: "去皮去骨鸡腿生重为 130~145 kcal（F 5.5~7.0g），带皮鸡腿达 185~210 kcal（F 12~14g），不可混用。",
          autoFixable: false,
        });
      } else if (/去皮/.test(name) && weightBasis !== "cooked") {
        if (safeKcal < 125 || safeKcal > 152 || safeP < 18 || safeP > 21 || safeF < 5 || safeF > 8) {
          const core = findGlobalCore("cn-chicken-thigh-skinless-raw");
          issues.push({
            code: "CN_BENCHMARK_DEVIATION",
            severity: "warning",
            title: "偏离去皮鸡腿肉（生）中国基准",
            detail: `去皮鸡腿生重基准为 130~145 kcal / P 18.5~20.0g / F 5.5~7.0g；当前为 ${safeKcal} kcal / P ${safeP}g / F ${safeF}g。`,
            autoFixable: true,
          });
          suggestedFix ??= applyCoreSuggestion(core, "对齐去皮去骨鸡腿肉生重基准");
        }
      }
    }

    // 4.8 猪里脊（生纯瘦肉）拦截误套猪肉均值 395 kcal / F 37g
    if (/(猪里脊|猪通脊)/.test(name) && !/(熏|烤|炸|糖醋|熟)/.test(name)) {
      if (safeKcal < 135 || safeKcal > 165 || safeF < 4.5 || safeF > 9.5 || safeP < 18.5) {
        const core = findGlobalCore("cn-pork-tenderloin-raw");
        issues.push({
          code: "CN_BENCHMARK_DEVIATION",
          severity: "error",
          title: "偏离猪里脊（生纯瘦肉）基准（疑似误套肥猪肉均值）",
          detail: `中国第6版猪里脊生肉基准为 143~155 kcal / P 19.6~21.0g / F 6.0~7.9g；当前为 ${safeKcal} kcal / P ${safeP}g / F ${safeF}g。`,
          autoFixable: true,
        });
        suggestedFix ??= applyCoreSuggestion(core, "修正为猪里脊生纯瘦肉基准");
      }
    } else if (/猪肉/.test(name) && !/(里脊|五花|梅花|后腿|前腿|门腔)/.test(name)) {
      issues.push({
        code: "AMBIGUOUS_VARIETY_OR_CUT",
        severity: "warning",
        title: "“猪肉”部位笼统（瘦里脊 vs 五花肉脂肪差 5 倍）",
        detail: "中国猪里脊约 144 kcal（F 7g），普通肥瘦猪肉均值高达 395 kcal（F 37g），请明确具体部位。",
        autoFixable: false,
      });
    }

    // 4.9 牛腱子 / 牛霖 / 瘦牛肉（生）与商超保水腌制牛排/虾仁检测
    if (/(牛腱|牛霖|牛后腿)/.test(name) && !/(卤|酱|盐水|熟)/.test(name) && weightBasis !== "cooked") {
      if (safeKcal < 100 || safeKcal > 135 || safeF > 5.5 || safeP < 19.5) {
        const core = findGlobalCore(/牛腱/.test(name) ? "cn-beef-shank-raw" : "cn-beef-round-raw");
        issues.push({
          code: "CN_BENCHMARK_DEVIATION",
          severity: "warning",
          title: "偏离牛腱/牛后腿瘦肉（生）基准",
          detail: `牛腱/牛霖生重基准为 106~125 kcal / P 20.2~22.2g / F 2.3~4.2g；当前为 ${safeKcal} kcal / P ${safeP}g / F ${safeF}g。`,
          autoFixable: true,
        });
        suggestedFix ??= applyCoreSuggestion(core, "对齐瘦牛肉生重基准");
      }
    }
    if (/(牛排|牛肉|虾仁)/.test(name) && !/(卤|酱|肉松|牛肉干|牛肉丸|饼|水煮|炖|熟)/.test(name)) {
      if (safeP < 18 || safeC > 3) {
        issues.push({
          code: "SUSPECTED_WATER_INJECTED_MEAT",
          severity: "warning",
          title: "疑似商超保水调理腌制肉 / 包冰水产",
          detail: `纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 ${safeP}g / 碳水 ${safeC}g，请核对配料表是否含保水剂、淀粉或卡拉胶。`,
          autoFixable: false,
        });
      }
    }

    // 4.10 鸡蛋（去壳生全蛋液）& 纯鸡蛋白（生）
    if (/鸡蛋白|蛋清/.test(name) && weightBasis !== "cooked") {
      if (safeKcal < 42 || safeKcal > 54 || safeP < 9.8 || safeF > 1) {
        const core = findGlobalCore("cn-egg-white-raw");
        issues.push({
          code: "CN_BENCHMARK_DEVIATION",
          severity: "warning",
          title: "偏离纯鸡蛋白（生）基准",
          detail: `纯鸡蛋白生重基准为 45~48 kcal / P 10.5~11.6g / F 0.1g；当前为 ${safeKcal} kcal / P ${safeP}g / F ${safeF}g。`,
          autoFixable: true,
        });
        suggestedFix ??= applyCoreSuggestion(core, "对齐纯鸡蛋白生重基准");
      }
    } else if (/鸡蛋/.test(name) && !/(炒|煎|炖|水煮|面|饼|蛋挞|熟)/.test(name) && weightBasis !== "cooked") {
      if (safeKcal < 134 || safeKcal > 150 || safeP < 12 || safeP > 14 || safeF < 8 || safeF > 10.8) {
        const core = findGlobalCore("cn-egg-whole-raw");
        issues.push({
          code: "CN_BENCHMARK_DEVIATION",
          severity: "warning",
          title: "偏离鸡蛋（去壳生全蛋液）中国基准",
          detail: `中国全蛋生重基准为 139~144 kcal / P 12.8~13.3g / C 1.5~2.8g / F 8.8~10.0g；当前为 ${safeKcal} kcal / C ${safeC}g。`,
          autoFixable: true,
        });
        suggestedFix ??= applyCoreSuggestion(core, "对齐中国生全蛋液基准");
      }
    }

    // 4.11 中式豆制品细分
    if (/豆腐|千张|百叶|腐竹/.test(name) && !/(豆浆|豆腐脑|豆腐干|臭豆腐|油豆腐|冻豆腐|奶豆腐)/.test(name)) {
      if (/千张|百叶/.test(name)) {
        if (safeKcal < 230 || safeKcal > 275 || safeP < 21) {
          const core = findGlobalCore("cn-tofu-sheets-raw");
          issues.push({
            code: "CN_BENCHMARK_DEVIATION",
            severity: "warning",
            title: "偏离千张/百叶基准",
            detail: `千张/百叶基准为 240~260 kcal / P ~24g；当前为 ${safeKcal} kcal / P ${safeP}g。`,
            autoFixable: true,
          });
          suggestedFix ??= applyCoreSuggestion(core, "对齐千张/百叶生重基准");
        }
      } else if (/腐竹/.test(name) && !/(泡发|湿|凉拌|炒)/.test(name)) {
        if (safeKcal < 430 || safeKcal > 495) {
          const core = findGlobalCore("cn-dried-yuba-raw");
          issues.push({
            code: "CN_BENCHMARK_DEVIATION",
            severity: "warning",
            title: "偏离干腐竹基准",
            detail: `干腐竹基准为 ~459 kcal；当前为 ${safeKcal} kcal（若已泡发请注明）。`,
            autoFixable: false,
          });
        }
      } else if (/北豆腐|老豆腐/.test(name)) {
        if (safeKcal < 90 || safeKcal > 125 || safeP < 8.5 || safeP > 13.5) {
          const core = findGlobalCore("cn-tofu-north-raw");
          issues.push({
            code: "CN_BENCHMARK_DEVIATION",
            severity: "warning",
            title: "偏离北豆腐/老豆腐基准",
            detail: `北豆腐基准为 98~116 kcal / P 9.2~12.2g；当前为 ${safeKcal} kcal / P ${safeP}g。`,
            autoFixable: true,
          });
          suggestedFix ??= applyCoreSuggestion(core, "对齐北豆腐生重基准");
        }
      } else if (/南豆腐|嫩豆腐/.test(name)) {
        if (safeKcal < 52 || safeKcal > 70 || safeP < 5 || safeP > 7) {
          const core = findGlobalCore("cn-tofu-south-raw");
          issues.push({
            code: "CN_BENCHMARK_DEVIATION",
            severity: "warning",
            title: "偏离南豆腐/嫩豆腐基准",
            detail: `南豆腐基准为 57~62 kcal / P 5.7~6.2g；当前为 ${safeKcal} kcal / P ${safeP}g。`,
            autoFixable: true,
          });
          suggestedFix ??= applyCoreSuggestion(core, "对齐南豆腐生重基准");
        }
      } else if (/内酯豆腐/.test(name)) {
        if (safeKcal < 42 || safeKcal > 58 || safeP < 4 || safeP > 6) {
          const core = findGlobalCore("cn-tofu-lactone-raw");
          issues.push({
            code: "CN_BENCHMARK_DEVIATION",
            severity: "warning",
            title: "偏离内酯豆腐基准",
            detail: `内酯豆腐基准为 ~50 kcal / P ~4.8g；当前为 ${safeKcal} kcal / P ${safeP}g。`,
            autoFixable: true,
          });
          suggestedFix ??= applyCoreSuggestion(core, "对齐内酯豆腐基准");
        }
      } else {
        issues.push({
          code: "AMBIGUOUS_VARIETY_OR_CUT",
          severity: "warning",
          title: "“豆腐”未按中式工艺细分（北/南/内酯/硬豆腐差异极大）",
          detail: "北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。",
          autoFixable: false,
        });
      }
    }
  }

  const verdict = computeVerdict(issues, suggestedFix);
  return {
    foodId: food.id,
    foodName: food.name,
    category: food.category,
    source: food.source,
    archived: Boolean(food.archivedAt),
    referenceCount: food.referenceCount ?? 0,
    current: {
      kcalPer100g: safeKcal,
      proteinPer100g: safeP,
      carbsPer100g: safeC,
      fatPer100g: safeF,
      fiberPer100g: safeFiber,
      weightBasis,
    },
    expectedKcal,
    expectedKcalWithFiber,
    verdict,
    issues,
    suggestedFix,
    duplicateGroupKey: null,
  };
}

function computeVerdict(issues: AuditIssue[], suggestedFix: AuditSuggestedFix | null): AuditVerdict {
  if (issues.length === 0) return "PASS";
  const hasNonAutoIssue = issues.some((issue) => !issue.autoFixable);
  if (!hasNonAutoIssue && suggestedFix != null) {
    return "AUTO_FIX";
  }
  return "MANUAL_REVIEW";
}

function scoreKeepPriority(food: CatalogFoodItem): number {
  let score = 0;
  if (food.source === "public") score += 1000;
  if (!food.archivedAt) score += 200;
  if (food.weightBasis === "raw") score += 50;
  else if (food.weightBasis === "ready_to_eat") score += 30;
  else if (food.weightBasis === "cooked") score += 10;
  if (!/副本|usda/i.test(food.name)) score += 20;
  score += Math.min(food.referenceCount ?? 0, 50);
  return score;
}

export function auditFoodCatalog(
  foods: CatalogFoodItem[],
  options: { checkDuplicates?: boolean } = {},
): CatalogAuditReport {
  const checkDuplicates = options.checkDuplicates ?? true;
  const results = foods.map((food) => auditSingleFood(food));
  const byId = new Map(foods.map((food) => [food.id, food]));
  const resultById = new Map(results.map((res) => [res.foodId, res]));

  const duplicateGroups: DuplicateFoodGroup[] = [];

  if (checkDuplicates) {
    const groups = new Map<string, CatalogFoodItem[]>();
    for (const food of foods) {
      const key = normalizeCanonicalFoodKey(food.name);
      const list = groups.get(key) ?? [];
      list.push(food);
      groups.set(key, list);
    }

    for (const [canonicalKey, groupItems] of groups.entries()) {
      const userItems = groupItems.filter((item) => item.source !== "public");
      const activeUserItems = userItems.filter((item) => !item.archivedAt);
      // 只有当个人库内部存在 >=2 条同源/近义条目（含至少 1 条未归档）时，才生成个人库重复合并组
      if (userItems.length < 2 || activeUserItems.length === 0) continue;

      const sorted = [...groupItems].sort((a, b) => scoreKeepPriority(b) - scoreKeepPriority(a));
      const recommendedKeepId = sorted[0].id;

      duplicateGroups.push({
        canonicalKey,
        recommendedKeepId,
        items: sorted.map((item) => ({
          id: item.id,
          name: item.name,
          source: item.source,
          weightBasis: String(item.weightBasis ?? "none"),
          kcalPer100g: item.kcalPer100g,
          archived: Boolean(item.archivedAt),
          referenceCount: item.referenceCount ?? 0,
        })),
      });

      for (const item of userItems) {
        const result = resultById.get(item.id);
        if (!result) continue;
        result.duplicateGroupKey = canonicalKey;
        const others = userItems
          .filter((other) => other.id !== item.id)
          .map((other) => `${other.name}(${other.weightBasis})`)
          .join("、");
        result.issues.push({
          code: "DUPLICATE_OR_SYNONYM_FOOD",
          severity: "warning",
          title: `与个人库「${others}」同源重复`,
          detail: `规范化食材键为“${canonicalKey}”，当前在历史计划中被引用 ${item.referenceCount ?? 0} 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。`,
          autoFixable: false,
        });
        result.verdict = computeVerdict(result.issues, result.suggestedFix);
      }
    }
  }

  let passCount = 0;
  let autoFixCount = 0;
  let manualReviewCount = 0;
  let activeTotal = 0;

  for (const r of results) {
    if (!r.archived) activeTotal += 1;
    if (r.verdict === "PASS") passCount += 1;
    else if (r.verdict === "AUTO_FIX") autoFixCount += 1;
    else manualReviewCount += 1;
  }

  // 验证 byId 映射保留供将来引用检查
  void byId;

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      total: results.length,
      activeTotal,
      passCount,
      autoFixCount,
      manualReviewCount,
      duplicateGroupCount: duplicateGroups.length,
    },
    results,
    duplicateGroups,
  };
}

/**
 * 实时校验中国包装食品录入表单（12% 偏差阈值）。
 */
export function evaluateFormMacros(input: {
  name: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number | null;
}): FormMacroEvaluation {
  const { name, kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g, fiberPer100g } = input;
  const p = Number.isFinite(proteinPer100g) ? Math.max(0, proteinPer100g) : 0;
  const c = Number.isFinite(carbsPer100g) ? Math.max(0, carbsPer100g) : 0;
  const f = Number.isFinite(fatPer100g) ? Math.max(0, fatPer100g) : 0;
  const fib = fiberPer100g != null && Number.isFinite(fiberPer100g) ? Math.max(0, fiberPer100g) : null;
  const recorded = Number.isFinite(kcalPer100g) ? Math.max(0, kcalPer100g) : 0;

  const expectedKcal = round1(4 * p + 4 * c + 9 * f);
  const expectedKcalWithFiber = fib != null && fib > 0 ? round1(expectedKcal + 2 * fib) : null;

  if (recorded <= 0 && expectedKcal <= 0) {
    return {
      expectedKcal: 0,
      expectedKcalWithFiber,
      deviationPct: 0,
      status: "idle",
      reasonCode: "OK",
      message: "填写每 100g 能量与三大营养素后实时校核 Atwater 能量守恒。",
      suggestedKcalFromKj: null,
    };
  }

  const trimmed = name.trim();
  const isOil = PURE_OIL_REGEX.test(trimmed) && !NON_OIL_EXCLUSION_REGEX.test(trimmed);
  if (isOil && recorded < 800) {
    return {
      expectedKcal,
      expectedKcalWithFiber,
      deviationPct: 100,
      status: "warning",
      reasonCode: "FAKE_ZERO_OIL",
      message: "纯油脂（含喷雾油）每 100g 热量应接近 899 kcal，请勿填写伪零卡或按单次按压录入。",
      suggestedKcalFromKj: null,
    };
  }

  const ratioBase = expectedKcal >= 10 ? recorded / expectedKcal : 0;
  const ratioFiber = expectedKcalWithFiber && expectedKcalWithFiber >= 10 ? recorded / expectedKcalWithFiber : 0;
  if ((ratioBase >= 3.85 && ratioBase <= 4.45) || (ratioFiber >= 3.85 && ratioFiber <= 4.45)) {
    const converted = round1(recorded / 4.184);
    return {
      expectedKcal,
      expectedKcalWithFiber,
      deviationPct: Math.round(Math.abs(recorded - expectedKcal) / Math.max(expectedKcal, 1) * 100),
      status: "warning",
      reasonCode: "KJ_SUSPECTED",
      message: `疑似把国标千焦 (${recorded} kJ) 直接填成了大卡！换算大卡应为 ${converted} kcal。`,
      suggestedKcalFromKj: converted,
    };
  }

  const diffBase = Math.abs(recorded - expectedKcal) / Math.max(expectedKcal, 1);
  const diffFiber =
    expectedKcalWithFiber != null
      ? Math.abs(recorded - expectedKcalWithFiber) / Math.max(expectedKcalWithFiber, 1)
      : diffBase;
  const minDiff = Math.min(diffBase, diffFiber);
  const deviationPct = Math.round(minDiff * 100);

  if (minDiff > 0.12 && Math.abs(recorded - expectedKcal) > 3) {
    if (recorded < expectedKcal * 0.55) {
      return {
        expectedKcal,
        expectedKcalWithFiber,
        deviationPct,
        status: "warning",
        reasonCode: "SERVING_MISMATCH",
        message: `偏差 ${deviationPct}%（理论 ${expectedKcal} kcal）：疑似把“每份包装”热量与“每 100g”营养素混填，或包装含大量不可消化膳食纤维/赤藓糖醇。`,
        suggestedKcalFromKj: null,
      };
    }
    return {
      expectedKcal,
      expectedKcalWithFiber,
      deviationPct,
      status: "warning",
      reasonCode: "FIBER_OR_POLYOL",
      message: `填写热量与 4P+4C+9F（${expectedKcal} kcal）偏差 ${deviationPct}%（> 12%）：可能由于包装含未计入的膳食纤维、糖醇或千焦误填。`,
      suggestedKcalFromKj: null,
    };
  }

  return {
    expectedKcal,
    expectedKcalWithFiber,
    deviationPct,
    status: "ok",
    reasonCode: "OK",
    message: `4P + 4C + 9F = ${expectedKcal} kcal，与标示热量偏差 ${deviationPct}%（<= 12% 正常）。`,
    suggestedKcalFromKj: null,
  };
}
