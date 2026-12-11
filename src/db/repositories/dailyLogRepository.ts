import type { SupabaseClient, User } from "@supabase/supabase-js";
import { readLocalDb, updateLocalDb } from "@/db/localStore";
import { mapDailyLogRowToMealRecord, mapMealRecordToUpsertPayload } from "@/db/repositories/mappers";
import { DAILY_LOG_WITH_ITEMS_SELECT, type DailyLogRow } from "@/db/schema";
import { dailyLogUpsertSchema, isoDateSchema } from "@/db/validators";
import type { DailyMealRecord } from "@/domain/meals";
import type { DayType } from "@/domain/metabolism";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

export async function getDailyLog(
  user: User,
  recordedOn: string,
  client?: SupabaseClient | null,
): Promise<DailyMealRecord | null> {
  const dateKey = isoDateSchema.parse(recordedOn);
  const supabase = client === undefined ? getSupabaseClient() : client;

  if (isLocalPreviewUser(user) || !supabase) {
    const localRow = readLocalDb(user.id).daily_logs.find((r) => r.recorded_on === dateKey);
    return localRow ? mapDailyLogRowToMealRecord(localRow) : null;
  }

  const { data, error } = await supabase
    .from("daily_logs")
    .select(DAILY_LOG_WITH_ITEMS_SELECT)
    .eq("user_id", user.id)
    .eq("recorded_on", dateKey)
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) return null;

  return mapDailyLogRowToMealRecord(data as unknown as DailyLogRow);
}

function mapDailyLogRowsToRecordMap(rows: DailyLogRow[]): Record<string, DailyMealRecord> {
  const recordMap: Record<string, DailyMealRecord> = {};
  for (const row of rows) {
    recordMap[row.recorded_on] = mapDailyLogRowToMealRecord(row);
  }
  return recordMap;
}

export async function listAllDailyLogs(
  user: User,
  limit = 500,
  client?: SupabaseClient | null,
): Promise<Record<string, DailyMealRecord>> {
  const supabase = client === undefined ? getSupabaseClient() : client;

  if (isLocalPreviewUser(user) || !supabase) {
    const localRows = [...readLocalDb(user.id).daily_logs]
      .sort((a, b) => b.recorded_on.localeCompare(a.recorded_on))
      .slice(0, limit);
    return mapDailyLogRowsToRecordMap(localRows);
  }

  const { data, error } = await supabase
    .from("daily_logs")
    .select(DAILY_LOG_WITH_ITEMS_SELECT)
    .eq("user_id", user.id)
    .order("recorded_on", { ascending: false })
    .limit(limit);

  if (error) {
    throw error;
  }

  const rows = (data ?? []) as unknown as DailyLogRow[];
  updateLocalDb(user.id, (prev) => ({ ...prev, daily_logs: rows }));
  return mapDailyLogRowsToRecordMap(rows);
}

export async function listDailyLogsInRange(
  user: User,
  startDate: string,
  endDate: string,
  client?: SupabaseClient | null,
): Promise<Record<string, DailyMealRecord>> {
  const start = isoDateSchema.parse(startDate);
  const end = isoDateSchema.parse(endDate);
  const supabase = client === undefined ? getSupabaseClient() : client;

  if (isLocalPreviewUser(user) || !supabase) {
    const localRows = readLocalDb(user.id).daily_logs.filter(
      (row) => row.recorded_on >= start && row.recorded_on <= end,
    );
    return mapDailyLogRowsToRecordMap(localRows);
  }

  const { data, error } = await supabase
    .from("daily_logs")
    .select(DAILY_LOG_WITH_ITEMS_SELECT)
    .eq("user_id", user.id)
    .gte("recorded_on", start)
    .lte("recorded_on", end)
    .order("recorded_on", { ascending: false });

  if (error) {
    throw error;
  }

  const rows = (data ?? []) as unknown as DailyLogRow[];
  updateLocalDb(user.id, (prev) => ({ ...prev, daily_logs: rows }));
  return mapDailyLogRowsToRecordMap(rows);
}

export async function saveDailyLog(
  user: User,
  input: {
    record: DailyMealRecord;
    resolvedDayType: DayType;
    resistanceSets: number;
    cardioMinutes: number;
    foodIdBySlug?: Map<string, string>;
    completed?: boolean;
  },
  client?: SupabaseClient | null,
): Promise<DailyMealRecord> {
  const rawPayload = mapMealRecordToUpsertPayload(input);
  const validated = dailyLogUpsertSchema.parse(rawPayload);
  const now = new Date().toISOString();
  const supabase = client === undefined ? getSupabaseClient() : client;

  if (isLocalPreviewUser(user) || !supabase) {
    const existing = readLocalDb(user.id).daily_logs.find((r) => r.recorded_on === validated.recorded_on);
    const logId = existing?.id ?? `local-dl-${validated.recorded_on}`;
    const localRow: DailyLogRow = {
      id: logId,
      user_id: user.id,
      recorded_on: validated.recorded_on,
      day_type: validated.day_type,
      day_type_overridden: validated.day_type_overridden,
      resistance_sets: validated.resistance_sets,
      cardio_min: validated.cardio_min,
      meal_sections: validated.meal_sections,
      completed: validated.completed,
      notes: validated.notes ?? null,
      created_at: existing?.created_at ?? now,
      updated_at: now,
      daily_log_items: validated.items.map((item, idx) => ({
        id: item.id ?? `local-item-${Date.now()}-${idx}`,
        daily_log_id: logId,
        user_id: user.id,
        meal_slot: item.meal_slot,
        sort_order: item.sort_order,
        food_id: item.food_id,
        is_ad_hoc: item.is_ad_hoc,
        legacy_food_ref: item.legacy_food_ref ?? null,
        food_name_snapshot: item.food_name_snapshot,
        food_category_snapshot: item.food_category_snapshot,
        weight_basis_snapshot: item.weight_basis_snapshot,
        weight_g: item.weight_g,
        locked: item.locked,
        min_weight_g: item.min_weight_g ?? null,
        max_weight_g: item.max_weight_g ?? null,
        dine_out_multiplier: item.dine_out_multiplier,
        hidden_oil_g: item.hidden_oil_g,
        snapshot_kcal: item.snapshot_kcal,
        snapshot_protein_g: item.snapshot_protein_g,
        snapshot_carbs_g: item.snapshot_carbs_g,
        snapshot_fat_g: item.snapshot_fat_g,
        snapshot_kcal_per_100g: item.snapshot_kcal_per_100g,
        snapshot_protein_g_per_100g: item.snapshot_protein_g_per_100g,
        snapshot_carbs_g_per_100g: item.snapshot_carbs_g_per_100g,
        snapshot_fat_g_per_100g: item.snapshot_fat_g_per_100g,
        created_at: now,
        updated_at: now,
      })),
    };
    updateLocalDb(user.id, (prev) => ({
      ...prev,
      daily_logs: [localRow, ...prev.daily_logs.filter((r) => r.recorded_on !== localRow.recorded_on)],
    }));
    return mapDailyLogRowToMealRecord(localRow);
  }

  const { data, error } = await supabase.rpc("upsert_daily_log_v1", {
    p_recorded_on: validated.recorded_on,
    p_day_type: validated.day_type,
    p_day_type_overridden: validated.day_type_overridden,
    p_resistance_sets: validated.resistance_sets,
    p_cardio_min: validated.cardio_min,
    p_meal_sections: validated.meal_sections,
    p_items: validated.items,
    p_completed: validated.completed,
    p_notes: validated.notes ?? null,
  });

  if (error) {
    throw error;
  }

  const returned = data as Record<string, unknown>;
  const row: DailyLogRow = {
    ...(returned as unknown as DailyLogRow),
    daily_log_items: Array.isArray(returned.items) ? (returned.items as DailyLogRow["daily_log_items"]) : [],
  };

  updateLocalDb(user.id, (prev) => ({
    ...prev,
    daily_logs: [row, ...prev.daily_logs.filter((r) => r.recorded_on !== row.recorded_on)],
  }));
  return mapDailyLogRowToMealRecord(row);
}

export async function applyMealPresetToDailyLog(
  user: User,
  input: {
    recordedOn: string;
    presetId: string;
    targetMealSlot?: string | null;
    dayType: DayType;
  },
  client?: SupabaseClient | null,
): Promise<DailyMealRecord | null> {
  const dateKey = isoDateSchema.parse(input.recordedOn);
  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    throw new Error("本地预览模式下请直接在当日餐次中添加食物。");
  }

  const { error } = await supabase.rpc("apply_meal_preset_v1", {
    p_recorded_on: dateKey,
    p_preset_id: input.presetId,
    p_target_meal_slot: input.targetMealSlot ?? null,
    p_day_type: input.dayType === "rest" ? "rest" : "train",
  });

  if (error) {
    throw error;
  }

  return getDailyLog(user, dateKey, supabase);
}
