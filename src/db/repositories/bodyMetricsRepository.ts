import type { SupabaseClient, User } from "@supabase/supabase-js";
import { readLocalDb, updateLocalDb } from "@/db/localStore";
import { mapBodyMetricRowToBodyLog } from "@/db/repositories/mappers";
import { BODY_METRIC_COLUMNS, type BodyMetricRow } from "@/db/schema";
import { bodyMetricInputSchema, isoDateSchema } from "@/db/validators";
import type { BodyLog } from "@/lib/bodyLogs";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

function toValidatedDbPayload(log: BodyLog) {
  const validWeight =
    log.weightKg != null && Number.isFinite(log.weightKg) && log.weightKg > 0 ? log.weightKg : null;
  return bodyMetricInputSchema.parse({
    recorded_on: log.logDate,
    fasted_weight_kg: validWeight,
    inbody_bf_pct: log.bodyFatPct ?? null,
    morning_weight_confirmed: validWeight ? (log.morningWeightConfirmed ?? true) : false,
    waist_cm: log.waistCm ?? null,
    chest_cm: log.chestCm ?? null,
    hip_cm: log.hipCm ?? null,
    shoulder_cm: log.shoulderCm ?? null,
    upper_arm_cm: log.upperArmCm ?? null,
    thigh_cm: log.thighCm ?? null,
    calf_cm: log.calfCm ?? null,
  });
}

export async function listBodyMetrics(
  user: User | null,
  limit = 400,
  client?: SupabaseClient | null,
): Promise<BodyLog[]> {
  if (!user) return [];
  const supabase = client === undefined ? getSupabaseClient() : client;

  if (isLocalPreviewUser(user) || !supabase) {
    return readLocalDb(user.id)
      .body_metrics.map(mapBodyMetricRowToBodyLog)
      .sort((a, b) => b.logDate.localeCompare(a.logDate))
      .slice(0, limit);
  }

  const { data, error } = await supabase
    .from("body_metrics")
    .select(BODY_METRIC_COLUMNS)
    .eq("user_id", user.id)
    .order("recorded_on", { ascending: false })
    .limit(limit);

  if (error) {
    throw error;
  }

  const rows = (data ?? []) as BodyMetricRow[];
  updateLocalDb(user.id, (prev) => ({ ...prev, body_metrics: rows }));
  return rows.map(mapBodyMetricRowToBodyLog);
}

export async function listBodyMetricsInRange(
  user: User | null,
  startDate: string,
  endDate: string,
  client?: SupabaseClient | null,
): Promise<BodyLog[]> {
  if (!user) return [];
  const start = isoDateSchema.parse(startDate);
  const end = isoDateSchema.parse(endDate);
  const supabase = client === undefined ? getSupabaseClient() : client;

  if (isLocalPreviewUser(user) || !supabase) {
    return readLocalDb(user.id)
      .body_metrics.filter((r) => r.recorded_on >= start && r.recorded_on <= end)
      .map(mapBodyMetricRowToBodyLog)
      .sort((a, b) => a.logDate.localeCompare(b.logDate));
  }

  const { data, error } = await supabase
    .from("body_metrics")
    .select(BODY_METRIC_COLUMNS)
    .eq("user_id", user.id)
    .gte("recorded_on", start)
    .lte("recorded_on", end)
    .order("recorded_on", { ascending: true });

  if (error) {
    throw error;
  }

  return ((data ?? []) as BodyMetricRow[]).map(mapBodyMetricRowToBodyLog);
}

export async function upsertBodyMetric(
  log: BodyLog,
  user: User | null,
  client?: SupabaseClient | null,
): Promise<BodyLog> {
  if (!user) {
    throw new Error("请先登录，再保存体测记录。");
  }
  const validated = toValidatedDbPayload(log);
  const supabase = client === undefined ? getSupabaseClient() : client;
  const now = new Date().toISOString();

  if (isLocalPreviewUser(user) || !supabase) {
    let savedRow: BodyMetricRow | null = null;
    updateLocalDb(user.id, (prev) => {
      const existing = prev.body_metrics.find((r) => r.recorded_on === validated.recorded_on);
      savedRow = {
        id: existing?.id ?? `local-bm-${validated.recorded_on}`,
        user_id: user.id,
        recorded_on: validated.recorded_on,
        fasted_weight_kg: validated.fasted_weight_kg ?? null,
        inbody_bf_pct: validated.inbody_bf_pct ?? null,
        morning_weight_confirmed: validated.morning_weight_confirmed,
        waist_cm: validated.waist_cm ?? null,
        chest_cm: validated.chest_cm ?? null,
        hip_cm: validated.hip_cm ?? null,
        shoulder_cm: validated.shoulder_cm ?? null,
        upper_arm_cm: validated.upper_arm_cm ?? null,
        thigh_cm: validated.thigh_cm ?? null,
        calf_cm: validated.calf_cm ?? null,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      return {
        ...prev,
        body_metrics: [
          savedRow,
          ...prev.body_metrics.filter((r) => r.recorded_on !== validated.recorded_on),
        ].sort((a, b) => b.recorded_on.localeCompare(a.recorded_on)),
      };
    });
    return mapBodyMetricRowToBodyLog(savedRow!);
  }

  const { data, error } = await supabase
    .from("body_metrics")
    .upsert({ user_id: user.id, ...validated }, { onConflict: "user_id,recorded_on" })
    .select(BODY_METRIC_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  const savedRow = data as BodyMetricRow;
  updateLocalDb(user.id, (prev) => ({
    ...prev,
    body_metrics: [
      savedRow,
      ...prev.body_metrics.filter((r) => r.recorded_on !== savedRow.recorded_on),
    ].sort((a, b) => b.recorded_on.localeCompare(a.recorded_on)),
  }));
  return mapBodyMetricRowToBodyLog(savedRow);
}

export async function deleteBodyMetric(
  logDate: string,
  user: User | null,
  client?: SupabaseClient | null,
): Promise<void> {
  if (!user) {
    throw new Error("请先登录，再删除体测记录。");
  }
  const dateKey = isoDateSchema.parse(logDate);
  updateLocalDb(user.id, (prev) => ({
    ...prev,
    body_metrics: prev.body_metrics.filter((r) => r.recorded_on !== dateKey),
  }));

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    return;
  }

  const { error } = await supabase
    .from("body_metrics")
    .delete()
    .eq("user_id", user.id)
    .eq("recorded_on", dateKey);

  if (error) {
    throw error;
  }
}
