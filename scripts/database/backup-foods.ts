import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { GLOBAL_CORE_FOODS } from "../../src/domain/globalFoods";
import { createAdminClient, errorMessage, option } from "./common";

interface SnapshotInput {
  exportedAt?: string;
  projectRef?: string;
  foods?: unknown[];
  foodOverrides?: unknown[];
  planFoodReferences?: unknown[];
}

function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

async function loadChinaCatalog() {
  const path = resolve(process.cwd(), "public/data/china-food-composition.json");
  const raw = await readFile(path, "utf8");
  return JSON.parse(raw) as { commit?: string; records?: unknown[] };
}

async function loadSupabaseData(): Promise<SnapshotInput> {
  const snapshotPath = option("snapshot");
  if (snapshotPath) {
    const raw = await readFile(resolve(process.cwd(), snapshotPath), "utf8");
    return JSON.parse(raw) as SnapshotInput;
  }

  const supabase = createAdminClient();
  const [foodsRes, overridesRes, plansRes] = await Promise.all([
    supabase.from("foods").select("*").order("created_at", { ascending: true }),
    supabase.from("food_overrides").select("*").order("created_at", { ascending: true }),
    supabase.from("daily_plans").select("meals"),
  ]);

  if (foodsRes.error) throw foodsRes.error;
  if (overridesRes.error) throw overridesRes.error;
  if (plansRes.error) throw plansRes.error;

  const refCounts = new Map<string, number>();
  for (const plan of plansRes.data ?? []) {
    if (!Array.isArray(plan.meals)) continue;
    for (const meal of plan.meals) {
      if (!meal || typeof meal !== "object" || !Array.isArray((meal as Record<string, unknown>).entries)) continue;
      for (const entry of (meal as Record<string, unknown>).entries as Array<Record<string, unknown>>) {
        if (typeof entry?.foodId === "string") {
          refCounts.set(entry.foodId, (refCounts.get(entry.foodId) ?? 0) + 1);
        }
      }
    }
  }

  return {
    exportedAt: new Date().toISOString(),
    foods: foodsRes.data ?? [],
    foodOverrides: overridesRes.data ?? [],
    planFoodReferences: Array.from(refCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([food_id, reference_count]) => ({ food_id, reference_count })),
  };
}

async function main() {
  const now = new Date();
  const backupDir = resolve(process.cwd(), "backups");
  await mkdir(backupDir, { recursive: true });

  const [chinaCatalog, remote] = await Promise.all([loadChinaCatalog(), loadSupabaseData()]);

  const backupPayload = {
    format: "nutritrain-foods-backup-v1",
    readOnly: true,
    createdAt: now.toISOString(),
    projectRef: remote.projectRef ?? "ytjyzsvcenhfjfoowpcp",
    counts: {
      globalCoreFoods: GLOBAL_CORE_FOODS.length,
      chinaCompositionRecords: Array.isArray(chinaCatalog.records) ? chinaCatalog.records.length : 0,
      userFoods: Array.isArray(remote.foods) ? remote.foods.length : 0,
      foodOverrides: Array.isArray(remote.foodOverrides) ? remote.foodOverrides.length : 0,
      referencedFoodIds: Array.isArray(remote.planFoodReferences) ? remote.planFoodReferences.length : 0,
    },
    globalCoreFoods: GLOBAL_CORE_FOODS,
    chinaCompositionMeta: {
      commit: chinaCatalog.commit ?? null,
      count: Array.isArray(chinaCatalog.records) ? chinaCatalog.records.length : 0,
    },
    chinaCompositionRecords: chinaCatalog.records ?? [],
    userFoods: remote.foods ?? [],
    foodOverrides: remote.foodOverrides ?? [],
    planFoodReferences: remote.planFoodReferences ?? [],
  };

  const outFile = option("output")
    ? resolve(process.cwd(), option("output")!)
    : resolve(backupDir, `foods-backup-${formatTimestamp(now)}.json`);

  await writeFile(outFile, `${JSON.stringify(backupPayload, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ ok: true, outFile, counts: backupPayload.counts }, null, 2));
}

main().catch((error) => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});
