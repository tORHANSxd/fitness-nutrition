import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createAdminClient, errorMessage, option } from "./common";

interface BaselineDailyChecksum {
  userId: string;
  recordedOn: string;
  source: "daily_plans" | "daily_checkins_snapshot";
  itemCount: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

interface BaselineBackup {
  schemaVersion: string;
  exportedAt: string;
  baseline: {
    foodCounts: {
      globalCore: number;
      customTotal: number;
      customActive: number;
      customArchived: number;
      overrides: number;
    };
    profileCount: number;
    bodyLogDays: number;
    protocolCount: number;
    templateCount: number;
    historicalIntakeDays: number;
    totalDailyCheckinRows: number;
    totalDailyPlanRows: number;
    totalMealEntries: number;
    grandTotals: {
      kcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
    };
    dailyChecksums: BaselineDailyChecksum[];
  };
}

interface PostDailyRow {
  user_id: string;
  recorded_on: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  item_count: number;
}

interface PostMigrationSnapshot {
  counts: {
    user_profiles: number;
    body_metrics: number;
    nutrition_targets: number;
    foods_system_active: number;
    foods_system_archived: number;
    foods_custom_orig: number;
    foods_custom_active: number;
    foods_custom_archived: number;
    foods_custom_stubs: number;
    meal_presets: number;
    daily_logs: number;
    daily_log_items: number;
  };
  dailyRows: PostDailyRow[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

async function resolveDefaultBaselinePath(): Promise<string> {
  const backupsDir = resolve(process.cwd(), "backups");
  const files = (await readdir(backupsDir))
    .filter((file) => file.startsWith("db-pre-refactor-") && file.endsWith(".json"))
    .sort();
  const latest = files.at(-1);
  if (!latest) {
    throw new Error("未在 backups/ 目录找到 db-pre-refactor-*.json 基线文件，请使用 --baseline 指定路径。");
  }
  return resolve(backupsDir, latest);
}

async function fetchLivePostSnapshot(): Promise<PostMigrationSnapshot> {
  const supabase = createAdminClient();
  const [
    foodsRes,
    profilesRes,
    metricsRes,
    targetsRes,
    presetsRes,
    logsRes,
    itemsRes,
  ] = await Promise.all([
    supabase.from("foods").select("id, source, slug, archived_at"),
    supabase.from("user_profiles").select("user_id", { count: "exact", head: true }),
    supabase.from("body_metrics").select("id", { count: "exact", head: true }),
    supabase.from("nutrition_targets").select("id", { count: "exact", head: true }),
    supabase.from("meal_presets").select("id", { count: "exact", head: true }),
    supabase.from("daily_logs").select("id, user_id, recorded_on"),
    supabase
      .from("daily_log_items")
      .select("daily_log_id, snapshot_kcal, snapshot_protein_g, snapshot_carbs_g, snapshot_fat_g"),
  ]);

  for (const res of [foodsRes, profilesRes, metricsRes, targetsRes, presetsRes, logsRes, itemsRes]) {
    if (res.error) throw res.error;
  }

  const foods = foodsRes.data ?? [];
  const logs = logsRes.data ?? [];
  const items = itemsRes.data ?? [];

  const byLogId = new Map<string, { kcal: number; p: number; c: number; f: number; count: number }>();
  for (const item of items) {
    const agg = byLogId.get(item.daily_log_id) ?? { kcal: 0, p: 0, c: 0, f: 0, count: 0 };
    agg.kcal += Number(item.snapshot_kcal ?? 0);
    agg.p += Number(item.snapshot_protein_g ?? 0);
    agg.c += Number(item.snapshot_carbs_g ?? 0);
    agg.f += Number(item.snapshot_fat_g ?? 0);
    agg.count += 1;
    byLogId.set(item.daily_log_id, agg);
  }

  const dailyRows: PostDailyRow[] = logs.map((log) => {
    const agg = byLogId.get(log.id) ?? { kcal: 0, p: 0, c: 0, f: 0, count: 0 };
    return {
      user_id: log.user_id,
      recorded_on: log.recorded_on,
      kcal: round2(agg.kcal),
      protein_g: round2(agg.p),
      carbs_g: round2(agg.c),
      fat_g: round2(agg.f),
      item_count: agg.count,
    };
  });

  return {
    counts: {
      user_profiles: profilesRes.count ?? 0,
      body_metrics: metricsRes.count ?? 0,
      nutrition_targets: targetsRes.count ?? 0,
      foods_system_active: foods.filter((f) => f.source === "system" && !f.archived_at).length,
      foods_system_archived: foods.filter((f) => f.source === "system" && f.archived_at).length,
      foods_custom_orig: foods.filter((f) => f.source === "custom" && !f.slug).length,
      foods_custom_active: foods.filter((f) => f.source === "custom" && !f.slug && !f.archived_at).length,
      foods_custom_archived: foods.filter((f) => f.source === "custom" && !f.slug && f.archived_at).length,
      foods_custom_stubs: foods.filter((f) => f.source === "custom" && Boolean(f.slug)).length,
      meal_presets: presetsRes.count ?? 0,
      daily_logs: logs.length,
      daily_log_items: items.length,
    },
    dailyRows,
  };
}

async function main() {
  const baselineArg = option("baseline");
  const postArg = option("post");

  const baselinePath = baselineArg ? resolve(process.cwd(), baselineArg) : await resolveDefaultBaselinePath();
  const baseline = JSON.parse(await readFile(baselinePath, "utf8")) as BaselineBackup;

  const post: PostMigrationSnapshot = postArg
    ? (JSON.parse(await readFile(resolve(process.cwd(), postArg), "utf8")) as PostMigrationSnapshot)
    : await fetchLivePostSnapshot();

  const failures: string[] = [];

  if (post.counts.foods_system_active < baseline.baseline.foodCounts.globalCore) {
    failures.push(
      `系统食物数不足：期望 >= ${baseline.baseline.foodCounts.globalCore}，实际 ${post.counts.foods_system_active}`,
    );
  }
  if (post.counts.foods_custom_orig !== baseline.baseline.foodCounts.customTotal) {
    failures.push(
      `个人自定义食物总数不一致：迁移前 ${baseline.baseline.foodCounts.customTotal}，迁移后 ${post.counts.foods_custom_orig}`,
    );
  }
  if (post.counts.foods_custom_active !== baseline.baseline.foodCounts.customActive) {
    failures.push(
      `个人活跃食物数不一致：迁移前 ${baseline.baseline.foodCounts.customActive}，迁移后 ${post.counts.foods_custom_active}`,
    );
  }
  if (post.counts.foods_custom_archived !== baseline.baseline.foodCounts.customArchived) {
    failures.push(
      `个人归档食物数不一致：迁移前 ${baseline.baseline.foodCounts.customArchived}，迁移后 ${post.counts.foods_custom_archived}`,
    );
  }
  if (post.counts.body_metrics !== baseline.baseline.bodyLogDays) {
    failures.push(
      `体测天数不一致：迁移前 ${baseline.baseline.bodyLogDays}，迁移后 ${post.counts.body_metrics}`,
    );
  }
  if (post.counts.daily_logs !== baseline.baseline.historicalIntakeDays) {
    failures.push(
      `历史打卡总天数不一致：迁移前 ${baseline.baseline.historicalIntakeDays}，迁移后 ${post.counts.daily_logs}`,
    );
  }

  const postByKey = new Map<string, PostDailyRow>();
  for (const row of post.dailyRows) {
    postByKey.set(`${row.user_id}::${row.recorded_on}`, row);
  }

  const diffs: Array<Record<string, unknown>> = [];
  let postGrandKcal = 0;
  let postGrandP = 0;
  let postGrandC = 0;
  let postGrandF = 0;

  for (const row of post.dailyRows) {
    postGrandKcal += row.kcal;
    postGrandP += row.protein_g;
    postGrandC += row.carbs_g;
    postGrandF += row.fat_g;
  }

  const tolerance = 0.05;
  for (const expected of baseline.baseline.dailyChecksums) {
    const key = `${expected.userId}::${expected.recordedOn}`;
    const actual = postByKey.get(key);
    if (!actual) {
      diffs.push({ key, issue: "MISSING_IN_POST", expected });
      continue;
    }
    postByKey.delete(key);

    if (
      Math.abs(actual.kcal - expected.kcal) > tolerance ||
      Math.abs(actual.protein_g - expected.proteinG) > tolerance ||
      Math.abs(actual.carbs_g - expected.carbsG) > tolerance ||
      Math.abs(actual.fat_g - expected.fatG) > tolerance
    ) {
      diffs.push({
        key,
        issue: "MACRO_MISMATCH",
        old: { kcal: expected.kcal, p: expected.proteinG, c: expected.carbsG, f: expected.fatG },
        new: { kcal: actual.kcal, p: actual.protein_g, c: actual.carbs_g, f: actual.fat_g },
      });
    }
  }

  for (const [extraKey, row] of postByKey.entries()) {
    diffs.push({ key: extraKey, issue: "EXTRA_IN_POST", actual: row });
  }

  if (diffs.length > 0) {
    failures.push(`逐日热量/三大营养素校验和存在 ${diffs.length} 条偏差`);
  }

  const grandTolerance = 0.5;
  if (
    Math.abs(round2(postGrandKcal) - baseline.baseline.grandTotals.kcal) > grandTolerance ||
    Math.abs(round2(postGrandP) - baseline.baseline.grandTotals.proteinG) > grandTolerance ||
    Math.abs(round2(postGrandC) - baseline.baseline.grandTotals.carbsG) > grandTolerance ||
    Math.abs(round2(postGrandF) - baseline.baseline.grandTotals.fatG) > grandTolerance
  ) {
    failures.push(
      `全局总热量校验和不一致：旧 (${baseline.baseline.grandTotals.kcal}, ${baseline.baseline.grandTotals.proteinG}, ${baseline.baseline.grandTotals.carbsG}, ${baseline.baseline.grandTotals.fatG}) vs 新 (${round2(postGrandKcal)}, ${round2(postGrandP)}, ${round2(postGrandC)}, ${round2(postGrandF)})`,
    );
  }

  if (failures.length > 0) {
    console.error("MIGRATION PARITY VERIFICATION FAILED:");
    for (const msg of failures) console.error(`  - ${msg}`);
    if (diffs.length > 0) console.table(diffs);
    process.exit(1);
  }

  console.log(
    JSON.stringify(
      {
        status: "PASSED",
        baselineFile: baselinePath,
        verifiedAt: new Date().toISOString(),
        foodParity: {
          systemActive: post.counts.foods_system_active,
          customTotal: post.counts.foods_custom_orig,
          customActive: post.counts.foods_custom_active,
          customArchived: post.counts.foods_custom_archived,
        },
        bodyMetricDays: post.counts.body_metrics,
        historicalIntakeDays: post.counts.daily_logs,
        dailyLogItems: post.counts.daily_log_items,
        grandTotals: {
          old: baseline.baseline.grandTotals,
          new: {
            kcal: round2(postGrandKcal),
            proteinG: round2(postGrandP),
            carbsG: round2(postGrandC),
            fatG: round2(postGrandF),
          },
        },
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(errorMessage(error));
  process.exit(1);
});
