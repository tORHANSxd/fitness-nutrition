import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  auditFoodCatalog,
  getIssueLabel,
  type CatalogAuditReport,
  type FoodAuditResult,
} from "../../src/domain/foodAuditEngine";
import { GLOBAL_CORE_FOODS, type CatalogFoodItem } from "../../src/domain/globalFoods";
import { createAdminClient, errorMessage, option } from "./common";

interface ChinaRawRecord {
  group: string;
  category?: string;
  foodCode: string;
  foodName: string;
  edible?: string;
  energyKCal?: string;
  CHO?: string;
  dietaryFiber?: string;
  protein?: string;
  fat?: string;
}

interface RawSupabaseFoodRow {
  id: string;
  name: string;
  category: string;
  kcal_per_100g: number | string;
  protein_per_100g: number | string;
  carbs_per_100g: number | string;
  fat_per_100g: number | string;
  fiber_per_100g?: number | string | null;
  source_kcal_per_100g?: number | string | null;
  source_carbs_per_100g?: number | string | null;
  carbohydrate_basis?: string | null;
  effective_energy_basis?: string | null;
  source_energy_method?: string | null;
  source_quality?: string | null;
  weight_basis?: string | null;
  cooked_raw_ratio?: number | string | null;
  serving_description?: string | null;
  archived_at?: string | null;
  base_food_id?: string | null;
}

interface BackupOrSnapshotFile {
  userFoods?: RawSupabaseFoodRow[];
  foods?: RawSupabaseFoodRow[];
  foodOverrides?: RawSupabaseFoodRow[];
  planFoodReferences?: Array<{ food_id: string; reference_count: number }>;
  chinaCompositionRecords?: ChinaRawRecord[];
}

function parseCfcd6Number(value: string | undefined): number {
  if (!value) return Number.NaN;
  if (value === "Tr") return 0;
  const cleaned = value.trim().replace(/\*$/, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

function mapRawRowToCatalogItem(
  row: RawSupabaseFoodRow,
  source: "user" | "override",
  refMap: Map<string, number>,
): CatalogFoodItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    kcalPer100g: Number(row.kcal_per_100g),
    proteinPer100g: Number(row.protein_per_100g),
    carbsPer100g: Number(row.carbs_per_100g),
    fatPer100g: Number(row.fat_per_100g),
    fiberPer100g: row.fiber_per_100g != null ? Number(row.fiber_per_100g) : null,
    weightBasis: row.weight_basis ?? "none",
    cookedRawRatio: row.cooked_raw_ratio != null ? Number(row.cooked_raw_ratio) : null,
    source,
    sourceKcalPer100g: row.source_kcal_per_100g != null ? Number(row.source_kcal_per_100g) : null,
    sourceCarbsPer100g: row.source_carbs_per_100g != null ? Number(row.source_carbs_per_100g) : null,
    carbohydrateBasis: row.carbohydrate_basis ?? null,
    effectiveEnergyBasis: row.effective_energy_basis ?? null,
    sourceEnergyMethod: row.source_energy_method ?? null,
    sourceQuality: row.source_quality ?? null,
    servingDescription: row.serving_description ?? null,
    archivedAt: row.archived_at ?? null,
    baseFoodId: row.base_food_id ?? null,
    referenceCount: refMap.get(row.id) ?? (row.base_food_id ? refMap.get(row.base_food_id) ?? 0 : 0),
  };
}

function mapCfcd6RecordToCatalogItem(row: ChinaRawRecord, refMap: Map<string, number>): CatalogFoodItem {
  const totalCho = parseCfcd6Number(row.CHO);
  const fiber = parseCfcd6Number(row.dietaryFiber);
  const protein = parseCfcd6Number(row.protein);
  const fat = parseCfcd6Number(row.fat);
  const kcal = parseCfcd6Number(row.energyKCal);
  const availableCarbs =
    Number.isFinite(totalCho) && Number.isFinite(fiber)
      ? Math.round((totalCho - fiber) * 100) / 100
      : totalCho;

  const isCooked = /(熟|炖|炒|煮|烤|卤|酱|熏|炸|蒸)/.test(row.foodName);
  const id = `public-cfcd6-${row.foodCode}`;

  return {
    id,
    name: row.foodName,
    category: row.category ?? row.group,
    kcalPer100g: kcal,
    proteinPer100g: protein,
    carbsPer100g: availableCarbs,
    fatPer100g: fat,
    fiberPer100g: Number.isFinite(fiber) ? fiber : null,
    weightBasis: isCooked ? "cooked" : "raw",
    cookedRawRatio: null,
    source: "public",
    sourceKcalPer100g: Number.isFinite(kcal) ? kcal : null,
    sourceCarbsPer100g: Number.isFinite(totalCho) ? totalCho : null,
    carbohydrateBasis: "total_including_fiber",
    effectiveEnergyBasis: "label",
    sourceEnergyMethod: "food_composition",
    sourceQuality: "matched_reference",
    referenceCount: refMap.get(id) ?? 0,
  };
}

async function resolveSnapshotPath(): Promise<string | null> {
  const explicit = option("snapshot");
  if (explicit) return resolve(process.cwd(), explicit);

  const backupDir = resolve(process.cwd(), "backups");
  try {
    const files = (await readdir(backupDir))
      .filter((name) => name.startsWith("foods-backup-") && name.endsWith(".json"))
      .sort();
    if (files.length > 0) {
      return resolve(backupDir, files[files.length - 1]);
    }
  } catch {
    // ignore missing backups directory
  }
  return null;
}

async function loadData(): Promise<{
  userItems: CatalogFoodItem[];
  overrideItems: CatalogFoodItem[];
  cfcd6Items: CatalogFoodItem[];
  dataSourceNote: string;
}> {
  const refMap = new Map<string, number>();
  const snapshotPath = await resolveSnapshotPath();

  let userRows: RawSupabaseFoodRow[] = [];
  let overrideRows: RawSupabaseFoodRow[] = [];
  let chinaRecords: ChinaRawRecord[] = [];
  let dataSourceNote = "";

  if (snapshotPath) {
    const raw = await readFile(snapshotPath, "utf8");
    const parsed = JSON.parse(raw) as BackupOrSnapshotFile;
    userRows = parsed.userFoods ?? parsed.foods ?? [];
    overrideRows = parsed.foodOverrides ?? [];
    for (const ref of parsed.planFoodReferences ?? []) {
      refMap.set(ref.food_id, Number(ref.reference_count) || 0);
    }
    chinaRecords = parsed.chinaCompositionRecords ?? [];
    dataSourceNote = `只读备份快照（${snapshotPath.split(/[\\/]/).pop()}）`;
  } else {
    const supabase = createAdminClient();
    const [foodsRes, overridesRes, plansRes] = await Promise.all([
      supabase.from("foods").select("*").order("created_at", { ascending: true }),
      supabase.from("food_overrides").select("*").order("created_at", { ascending: true }),
      supabase.from("daily_plans").select("meals"),
    ]);
    if (foodsRes.error) throw foodsRes.error;
    if (overridesRes.error) throw overridesRes.error;
    if (plansRes.error) throw plansRes.error;
    userRows = (foodsRes.data ?? []) as RawSupabaseFoodRow[];
    overrideRows = (overridesRes.data ?? []) as RawSupabaseFoodRow[];
    for (const plan of plansRes.data ?? []) {
      if (!Array.isArray(plan.meals)) continue;
      for (const meal of plan.meals) {
        if (!meal || typeof meal !== "object" || !Array.isArray((meal as Record<string, unknown>).entries)) continue;
        for (const entry of (meal as Record<string, unknown>).entries as Array<Record<string, unknown>>) {
          if (typeof entry?.foodId === "string") {
            refMap.set(entry.foodId, (refMap.get(entry.foodId) ?? 0) + 1);
          }
        }
      }
    }
    dataSourceNote = "Supabase 实时只读连接";
  }

  if (chinaRecords.length === 0) {
    const rawChina = await readFile(resolve(process.cwd(), "public/data/china-food-composition.json"), "utf8");
    const parsedChina = JSON.parse(rawChina) as { records?: ChinaRawRecord[] };
    chinaRecords = parsedChina.records ?? [];
  }

  return {
    userItems: userRows.map((row) => mapRawRowToCatalogItem(row, "user", refMap)),
    overrideItems: overrideRows.map((row) => mapRawRowToCatalogItem(row, "override", refMap)),
    cfcd6Items: chinaRecords.map((row) => mapCfcd6RecordToCatalogItem(row, refMap)),
    dataSourceNote,
  };
}

function sourceLabel(source: CatalogFoodItem["source"]): string {
  if (source === "public") return "全局";
  if (source === "override") return "个人覆盖";
  return "个人";
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function formatIssueTable(rows: FoodAuditResult[]): string {
  if (rows.length === 0) {
    return "_无异常条目。_\n";
  }
  const lines = [
    "| 来源 | 食物名称 | 当前 P/C/F/kcal (基准) | 判定 | 检出问题类型 | 建议中国生重标准修正值 |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const r of rows) {
    const macros = `P ${r.current.proteinPer100g} / C ${r.current.carbsPer100g} / F ${r.current.fatPer100g} / ${r.current.kcalPer100g} kcal (${r.current.weightBasis})${r.archived ? " [已归档]" : ""}`;
    const issueStr = r.issues.map((i) => `\`${i.code}\` ${getIssueLabel(i.code)}`).join("<br/>");
    const fixStr = r.suggestedFix
      ? escapeCell(r.suggestedFix.label)
      : escapeCell(r.issues.map((i) => i.detail).slice(0, 2).join("；"));
    lines.push(
      `| ${sourceLabel(r.source)} | ${escapeCell(r.foodName)} | ${escapeCell(macros)} | \`${r.verdict}\` | ${issueStr} | ${fixStr} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

function buildMarkdownReport(params: {
  dataSourceNote: string;
  mainReport: CatalogAuditReport;
  cfcd6Report: CatalogAuditReport;
  globalCount: number;
  userCount: number;
  overrideCount: number;
}): string {
  const { dataSourceNote, mainReport, cfcd6Report, globalCount, userCount, overrideCount } = params;
  const globalResults = mainReport.results.filter((r) => r.source === "public");
  const personalResults = mainReport.results.filter((r) => r.source !== "public");
  const personalAbnormal = personalResults.filter((r) => r.verdict !== "PASS");
  const globalAbnormal = globalResults.filter((r) => r.verdict !== "PASS");

  const globalPass = globalResults.filter((r) => r.verdict === "PASS").length;
  const personalPass = personalResults.filter((r) => r.verdict === "PASS").length;
  const personalAutoFix = personalResults.filter((r) => r.verdict === "AUTO_FIX").length;
  const personalManual = personalResults.filter((r) => r.verdict === "MANUAL_REVIEW").length;

  const cfcd6Abnormal = cfcd6Report.results.filter((r) => r.verdict !== "PASS");
  const cfcd6IssueCounts = new Map<string, number>();
  for (const row of cfcd6Abnormal) {
    for (const issue of row.issues) {
      cfcd6IssueCounts.set(issue.code, (cfcd6IssueCounts.get(issue.code) ?? 0) + 1);
    }
  }

  const lines: string[] = [
    "# 食物库全量审计报告（中国买菜 + 净生重标准）",
    "",
    `- 生成时间：\`${mainReport.generatedAt}\``,
    `- 审计数据源：${dataSourceNote} + 中国生重核心基准库（\`GLOBAL_CORE_FOODS\`）+ 《中国食物成分表（第6版）》（\`public/data/china-food-composition.json\`）`,
    "- 审计准则：Atwater 能量守恒（含 GB 28050 千焦 4.184 误填检测）、生重/熟重/开袋即食基准校验、《中国食物成分表（第6版）》11 组本土生鲜区间校对、重复项与历史 `foodId` 引用安全检查。",
    "",
    "## 1. 审计总览统计",
    "",
    "| 数据分层 | 食物总数 | `PASS` | `AUTO_FIX` | `MANUAL_REVIEW` | 重复分组数 |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    `| 全局生重核心库 (\`GLOBAL_CORE_FOODS\`) | ${globalCount} | ${globalPass} | ${globalResults.filter((r) => r.verdict === "AUTO_FIX").length} | ${globalResults.filter((r) => r.verdict === "MANUAL_REVIEW").length} | 0 |`,
    `| 个人食物库 + 个人覆盖 (\`foods\` ${userCount} + \`food_overrides\` ${overrideCount}) | ${personalResults.length} | ${personalPass} | ${personalAutoFix} | ${personalManual} | ${mainReport.duplicateGroups.length} |`,
    `| 《中国食物成分表（第6版）》全表 (\`china-food-composition.json\`) | ${cfcd6Report.summary.total} | ${cfcd6Report.summary.passCount} | ${cfcd6Report.summary.autoFixCount} | ${cfcd6Report.summary.manualReviewCount} | — |`,
    "",
    "## 2. 个人食物库与个人覆盖异常明细",
    "",
    `共检出 **${personalAbnormal.length}** 条异常记录（其中 \`AUTO_FIX\` ${personalAutoFix} 条，\`MANUAL_REVIEW\` ${personalManual} 条）。**注：本报告为只读审计输出，不会未经确认直接覆写线上个人库；请在前端「食物库体检」抽屉中逐条或批量确认处理。**`,
    "",
    formatIssueTable(personalAbnormal),
    "## 3. 全局生重核心库异常明细",
    "",
    globalAbnormal.length === 0
      ? `全局生重核心基准库全部 **${globalCount}** 条食物 100% 通过校验（\`PASS\`）。\n`
      : formatIssueTable(globalAbnormal),
    "## 4. 同名 / 近义重复项与历史引用安全分析",
    "",
  ];

  if (mainReport.duplicateGroups.length === 0) {
    lines.push("_未发现同名或近义重复食物。_", "");
  } else {
    lines.push(
      "| 规范化食材键 | 建议保留条目 | 组内全部条目（含来源、生熟基准、历史 `daily_plans` 引用次数） |",
      "| --- | --- | --- |",
    );
    for (const grp of mainReport.duplicateGroups) {
      const keep = grp.items.find((i) => i.id === grp.recommendedKeepId);
      const itemDesc = grp.items
        .map(
          (i) =>
            `${i.name} [${sourceLabel(i.source)}, ${i.weightBasis}, ${i.kcalPer100g} kcal, 引用 ${i.referenceCount} 次${i.archived ? ", 已归档" : ""}]`,
        )
        .join("<br/>");
      lines.push(
        `| \`${escapeCell(grp.canonicalKey)}\` | ${escapeCell(keep?.name ?? grp.recommendedKeepId)} | ${itemDesc} |`,
      );
    }
    lines.push("");
  }

  lines.push(
    "## 5. 《中国食物成分表（第6版）》1,677 条底层参考数据质量摘要",
    "",
    `- 总记录数：${cfcd6Report.summary.total} 条，其中直接通过 **${cfcd6Report.summary.passCount}** 条，存在字段缺失/失配/命名歧义等告警 **${cfcd6Abnormal.length}** 条（原数据文件 \`public/data/china-food-composition.json\` 按既有口径保持原样只读引用，不在前端默认推荐清单中直接暴露残缺行）。`,
    "",
    "| 问题类型 | 检出条数 | 说明 |",
    "| --- | ---: | --- |",
  );
  for (const [code, count] of Array.from(cfcd6IssueCounts.entries()).sort((a, b) => b[1] - a[1])) {
    lines.push(`| \`${code}\` ${getIssueLabel(code as FoodAuditResult["issues"][number]["code"])} | ${count} | 成分表原始字段缺失（如“—”）或混合菜/半成品 |`);
  }

  lines.push(
    "",
    "### 成分表参考库中重点关注的异常条目（前 30 条）",
    "",
    formatIssueTable(cfcd6Abnormal.slice(0, 30)),
  );

  return lines.join("\n");
}

async function main() {
  const { userItems, overrideItems, cfcd6Items, dataSourceNote } = await loadData();
  const combinedForMainAudit: CatalogFoodItem[] = [...GLOBAL_CORE_FOODS, ...userItems, ...overrideItems];
  const mainReport = auditFoodCatalog(combinedForMainAudit, { checkDuplicates: true });
  const cfcd6Report = auditFoodCatalog(cfcd6Items, { checkDuplicates: false });

  const markdown = buildMarkdownReport({
    dataSourceNote,
    mainReport,
    cfcd6Report,
    globalCount: GLOBAL_CORE_FOODS.length,
    userCount: userItems.length,
    overrideCount: overrideItems.length,
  });

  const outPath = resolve(process.cwd(), option("output") ?? "docs/FOOD_DB_AUDIT_REPORT.md");
  await mkdir(resolve(outPath, ".."), { recursive: true });
  await writeFile(outPath, markdown, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: true,
        reportPath: outPath,
        mainSummary: mainReport.summary,
        cfcd6Summary: cfcd6Report.summary,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});
