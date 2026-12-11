import type {
  BodyMetricRow,
  DailyLogRow,
  FoodRow,
  MealPresetRow,
  NutritionTargetRow,
  UserProfileRow,
} from "@/db/schema";

export interface LocalDbSnapshotV2 {
  version: 2;
  user_profile: UserProfileRow | null;
  body_metrics: BodyMetricRow[];
  nutrition_targets: NutritionTargetRow[];
  custom_foods: FoodRow[];
  meal_presets: MealPresetRow[];
  daily_logs: DailyLogRow[];
}

function dbStorageKey(userId: string): string {
  return `fn-db-v2:${userId}`;
}

export function createEmptyLocalDb(): LocalDbSnapshotV2 {
  return {
    version: 2,
    user_profile: null,
    body_metrics: [],
    nutrition_targets: [],
    custom_foods: [],
    meal_presets: [],
    daily_logs: [],
  };
}

export function readLocalDb(userId: string): LocalDbSnapshotV2 {
  if (typeof window === "undefined") {
    return createEmptyLocalDb();
  }
  try {
    const raw = window.localStorage.getItem(dbStorageKey(userId));
    if (!raw) return createEmptyLocalDb();
    const parsed = JSON.parse(raw) as Partial<LocalDbSnapshotV2>;
    return {
      version: 2,
      user_profile: parsed.user_profile ?? null,
      body_metrics: Array.isArray(parsed.body_metrics) ? parsed.body_metrics : [],
      nutrition_targets: Array.isArray(parsed.nutrition_targets) ? parsed.nutrition_targets : [],
      custom_foods: Array.isArray(parsed.custom_foods) ? parsed.custom_foods : [],
      meal_presets: Array.isArray(parsed.meal_presets) ? parsed.meal_presets : [],
      daily_logs: Array.isArray(parsed.daily_logs) ? parsed.daily_logs : [],
    };
  } catch {
    return createEmptyLocalDb();
  }
}

export function writeLocalDb(userId: string, snapshot: LocalDbSnapshotV2): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(dbStorageKey(userId), JSON.stringify(snapshot));
  } catch {
    // ignore quota errors
  }
}

export function updateLocalDb(
  userId: string,
  updater: (prev: LocalDbSnapshotV2) => LocalDbSnapshotV2,
): LocalDbSnapshotV2 {
  const next = updater(readLocalDb(userId));
  writeLocalDb(userId, next);
  return next;
}
