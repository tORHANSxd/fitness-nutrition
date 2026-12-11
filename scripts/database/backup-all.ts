import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { GLOBAL_CORE_FOODS } from "../../src/domain/globalFoods";
import { createAdminClient, errorMessage, option } from "./common";

interface DailyChecksumEntry {
  userId: string;
  recordedOn: string;
  source: "daily_plans" | "daily_checkins_snapshot";
  itemCount: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

interface RawTablesSnapshot {
  profiles?: Record<string, unknown>[];
  body_logs?: Record<string, unknown>[];
  foods?: Record<string, unknown>[];
  food_overrides?: Record<string, unknown>[];
  daily_plans?: Record<string, unknown>[];
  daily_checkins?: Record<string, unknown>[];
  user_plan_protocols?: Record<string, unknown>[];
  planner_templates?: Record<string, unknown>[];
  planner_drafts?: Record<string, unknown>[];
  nutrition_standard_proposals?: Record<string, unknown>[];
  plan_day_overrides?: Record<string, unknown>[];
  workout_sessions?: Record<string, unknown>[];
}

function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function num(v: unknown, fallback = 0): number {
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = sortKeysDeep(obj[key]);
    }
    return sorted;
  }
  return value;
}

export function computeSha256(payload: unknown): string {
  const canonical = JSON.stringify(sortKeysDeep(payload));
  return createHash("sha256").update(canonical).digest("hex");
}

function extractChecksumsFromTables(tables: Required<RawTablesSnapshot>): {
  dailyChecksums: DailyChecksumEntry[];
  historicalIntakeDays: number;
} {
  const checksumMap = new Map<string, DailyChecksumEntry>();

  for (const plan of tables.daily_plans) {
    const userId = String(plan.user_id ?? "");
    const recordedOn = String(plan.plan_date ?? "");
    if (!userId || !recordedOn) continue;

    let itemCount = 0;
    let kcal = 0;
    let proteinG = 0;
    let carbsG = 0;
    let fatG = 0;

    const meals = Array.isArray(plan.meals) ? plan.meals : [];
    for (const meal of meals) {
      if (!meal || typeof meal !== "object") continue;
      const entries = Array.isArray((meal as Record<string, unknown>).entries)
        ? ((meal as Record<string, unknown>).entries as Record<string, unknown>[])
        : [];
      for (const entry of entries) {
        if (!entry || typeof entry !== "object") continue;
        itemCount += 1;
        const grams = num(entry.grams, 0);
        const snap = entry.foodSnapshot as Record<string, unknown> | undefined;
        if (snap && typeof snap === "object") {
          const factor = grams / 100;
          kcal += factor * num(snap.kcalPer100g, 0);
          proteinG += factor * num(snap.proteinPer100g, 0);
          carbsG += factor * num(snap.carbsPer100g, 0);
          fatG += factor * num(snap.fatPer100g, 0);
        }
      }
    }

    const key = `${userId}:${recordedOn}`;
    checksumMap.set(key, {
      userId,
      recordedOn,
      source: "daily_plans",
      itemCount,
      kcal: round2(kcal),
      proteinG: round2(proteinG),
      carbsG: round2(carbsG),
      fatG: round2(fatG),
    });
  }

  for (const checkin of tables.daily_checkins) {
    const userId = String(checkin.user_id ?? "");
    const recordedOn = String(checkin.plan_date ?? "");
    if (!userId || !recordedOn) continue;
    const key = `${userId}:${recordedOn}`;
    if (checksumMap.has(key)) continue;

    const actual = checkin.actual as Record<string, unknown> | undefined;
    const totalsSnapshot = actual?.totalsSnapshot as Record<string, unknown> | undefined;
    const hasTotals = totalsSnapshot && typeof totalsSnapshot === "object";
    checksumMap.set(key, {
      userId,
      recordedOn,
      source: "daily_checkins_snapshot",
      itemCount: hasTotals ? 1 : 0,
      kcal: round2(num(totalsSnapshot?.kcal, 0)),
      proteinG: round2(num(totalsSnapshot?.protein, 0)),
      carbsG: round2(num(totalsSnapshot?.carbs, 0)),
      fatG: round2(num(totalsSnapshot?.fat, 0)),
    });
  }

  const dailyChecksums = Array.from(checksumMap.values()).sort((a, b) =>
    a.userId !== b.userId ? a.userId.localeCompare(b.userId) : a.recordedOn.localeCompare(b.recordedOn),
  );

  return {
    dailyChecksums,
    historicalIntakeDays: dailyChecksums.length,
  };
}

async function fetchTablesFromSupabase(): Promise<Required<RawTablesSnapshot>> {
  const supabase = createAdminClient();
  const tableNames: Array<keyof RawTablesSnapshot> = [
    "profiles",
    "body_logs",
    "foods",
    "food_overrides",
    "daily_plans",
    "daily_checkins",
    "user_plan_protocols",
    "planner_templates",
    "planner_drafts",
    "nutrition_standard_proposals",
    "plan_day_overrides",
    "workout_sessions",
  ];

  const entries = await Promise.all(
    tableNames.map(async (name) => {
      const res = await supabase.from(name).select("*");
      if (res.error) throw res.error;
      return [name, (res.data ?? []) as Record<string, unknown>[]] as const;
    }),
  );

  return Object.fromEntries(entries) as Required<RawTablesSnapshot>;
}

async function loadTables(): Promise<Required<RawTablesSnapshot>> {
  const snapshotPath = option("snapshot");
  if (snapshotPath) {
    const raw = await readFile(resolve(process.cwd(), snapshotPath), "utf8");
    const parsed = JSON.parse(raw) as RawTablesSnapshot;
    return {
      profiles: parsed.profiles ?? [],
      body_logs: parsed.body_logs ?? [],
      foods: parsed.foods ?? [],
      food_overrides: parsed.food_overrides ?? [],
      daily_plans: parsed.daily_plans ?? [],
      daily_checkins: parsed.daily_checkins ?? [],
      user_plan_protocols: parsed.user_plan_protocols ?? [],
      planner_templates: parsed.planner_templates ?? [],
      planner_drafts: parsed.planner_drafts ?? [],
      nutrition_standard_proposals: parsed.nutrition_standard_proposals ?? [],
      plan_day_overrides: parsed.plan_day_overrides ?? [],
      workout_sessions: parsed.workout_sessions ?? [],
    };
  }
  return fetchTablesFromSupabase();
}

async function main() {
  const now = new Date();
  const backupDir = resolve(process.cwd(), "backups");
  await mkdir(backupDir, { recursive: true });

  const tables = await loadTables();
  const { dailyChecksums, historicalIntakeDays } = extractChecksumsFromTables(tables);

  const customActive = tables.foods.filter((f) => f.archived_at == null).length;
  const customArchived = tables.foods.filter((f) => f.archived_at != null).length;

  const baseline = {
    foodCounts: {
      globalCore: GLOBAL_CORE_FOODS.length,
      customTotal: tables.foods.length,
      customActive,
      customArchived,
      overrides: tables.food_overrides.length,
    },
    profileCount: tables.profiles.length,
    bodyLogDays: tables.body_logs.length,
    protocolCount: tables.user_plan_protocols.length,
    templateCount: tables.planner_templates.length,
    historicalIntakeDays,
    totalDailyCheckinRows: tables.daily_checkins.length,
    totalDailyPlanRows: tables.daily_plans.length,
    totalMealEntries: dailyChecksums.reduce((sum, item) => sum + item.itemCount, 0),
    grandTotals: {
      kcal: round2(dailyChecksums.reduce((sum, item) => sum + item.kcal, 0)),
      proteinG: round2(dailyChecksums.reduce((sum, item) => sum + item.proteinG, 0)),
      carbsG: round2(dailyChecksums.reduce((sum, item) => sum + item.carbsG, 0)),
      fatG: round2(dailyChecksums.reduce((sum, item) => sum + item.fatG, 0)),
    },
    dailyChecksums,
  };

  const body = {
    schemaVersion: "1.0.0-pre-refactor",
    exportedAt: now.toISOString(),
    projectRef: "ytjyzsvcenhfjfoowpcp",
    baseline,
    globalCoreFoods: GLOBAL_CORE_FOODS,
    tables,
  };

  const sha256 = computeSha256({ baseline, globalCoreFoods: GLOBAL_CORE_FOODS, tables });
  const finalPayload = {
    ...body,
    sha256,
  };

  const outFile = option("output")
    ? resolve(process.cwd(), option("output")!)
    : resolve(backupDir, `db-pre-refactor-${formatTimestamp(now)}.json`);

  await writeFile(outFile, `${JSON.stringify(finalPayload, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: true,
        outFile,
        sha256,
        foodCounts: baseline.foodCounts,
        bodyLogDays: baseline.bodyLogDays,
        historicalIntakeDays: baseline.historicalIntakeDays,
        grandTotals: baseline.grandTotals,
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
