"use client";

import type { User } from "@supabase/supabase-js";
import { addDays, dateKeyInRange } from "@/lib/dateTime";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

export class StorageAuthError extends Error {
  constructor() {
    super("请先登录，再保存或查看你的记录。");
    this.name = "StorageAuthError";
  }
}

export interface BodyLog {
  logDate: string; // YYYY-MM-DD（对应 body_logs.plan_date）
  weightKg?: number | null;
  morningWeightConfirmed?: boolean | null;
  bodyFatPct?: number | null;
  waistCm?: number | null;
  chestCm?: number | null;
  hipCm?: number | null;
  shoulderCm?: number | null;
  upperArmCm?: number | null;
  thighCm?: number | null;
  calfCm?: number | null;
}

export type BodyMetricKey = Exclude<keyof BodyLog, "logDate" | "morningWeightConfirmed">;

export interface BodyMetricField {
  key: BodyMetricKey;
  label: string;
  unit: string;
  color: string;
}

export const bodyMetricFields: BodyMetricField[] = [
  { key: "weightKg", label: "体重", unit: "kg", color: "#0891B2" },
  { key: "bodyFatPct", label: "体脂率", unit: "%", color: "#7C3AED" },
  { key: "waistCm", label: "腰围", unit: "cm", color: "#059669" },
  { key: "chestCm", label: "胸围", unit: "cm", color: "#D97706" },
  { key: "hipCm", label: "臀围", unit: "cm", color: "#B08968" },
  { key: "shoulderCm", label: "肩宽", unit: "cm", color: "#6E8CA8" },
  { key: "upperArmCm", label: "臂围", unit: "cm", color: "#E11D48" },
  { key: "thighCm", label: "大腿围", unit: "cm", color: "#7C8B64" },
  { key: "calfCm", label: "小腿围", unit: "cm", color: "#9A8FA6" }
];

const rowFieldByKey: Record<BodyMetricKey, string> = {
  weightKg: "weight_kg",
  bodyFatPct: "body_fat_pct",
  waistCm: "waist_cm",
  chestCm: "chest_cm",
  hipCm: "hip_cm",
  shoulderCm: "shoulder_cm",
  upperArmCm: "upper_arm_cm",
  thighCm: "thigh_cm",
  calfCm: "calf_cm"
};
const bodyLogColumns = "morning_weight_confirmed,plan_date,weight_kg,body_fat_pct,waist_cm,chest_cm,hip_cm,shoulder_cm,upper_arm_cm,thigh_cm,calf_cm" as const;
const LOCAL_BODY_LOGS_KEY = "fn-body-logs-v1";

function toNumberOrNull(value: unknown): number | null {
  if (value == null || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function mapBodyLogRow(row: Record<string, unknown>): BodyLog {
  const log: BodyLog = {
    logDate: String(row.plan_date ?? ""),
    morningWeightConfirmed: typeof row.morning_weight_confirmed === "boolean" ? row.morning_weight_confirmed : null
  };
  for (const field of bodyMetricFields) {
    log[field.key] = toNumberOrNull(row[rowFieldByKey[field.key]]);
  }
  return log;
}

export function bodyLogToRow(userId: string, log: BodyLog) {
  const validWeight = log.weightKg != null && Number.isFinite(log.weightKg) && log.weightKg > 0 ? log.weightKg : null;
  const row: Record<string, unknown> = {
    user_id: userId,
    plan_date: log.logDate,
    morning_weight_confirmed: validWeight ? (log.morningWeightConfirmed ?? null) : null
  };
  for (const field of bodyMetricFields) {
    row[rowFieldByKey[field.key]] = log[field.key] ?? null;
  }
  return row;
}

export function mergeLatestBodyMetrics<T extends { weightKg: number; bodyFatPct?: number | null }>(profile: T, logs: BodyLog[]): T {
  const newestFirst = [...logs].sort((a, b) => b.logDate.localeCompare(a.logDate));
  const latestWeight = newestFirst.find((log) => log.weightKg != null && log.weightKg > 0)?.weightKg;
  const latestBodyFat = newestFirst.find((log) => log.bodyFatPct != null && log.bodyFatPct > 0)?.bodyFatPct;
  if (latestWeight == null && latestBodyFat == null) {
    return profile;
  }
  return {
    ...profile,
    ...(latestWeight != null ? { weightKg: latestWeight } : {}),
    ...(latestBodyFat != null ? { bodyFatPct: latestBodyFat } : {})
  };
}

export function filterLogsByRange(logs: BodyLog[], rangeDays: number | "all", today: string): BodyLog[] {
  const sorted = [...logs].sort((a, b) => a.logDate.localeCompare(b.logDate));
  if (rangeDays === "all") {
    return sorted;
  }
  const start = addDays(today, -(rangeDays - 1));
  return sorted.filter((log) => dateKeyInRange(log.logDate, start, today));
}

function readLocalBodyLogs(): BodyLog[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_BODY_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalBodyLogs(logs: BodyLog[]): void {
  try {
    window.localStorage.setItem(LOCAL_BODY_LOGS_KEY, JSON.stringify(logs));
  } catch {
    // ignore quota error
  }
}

function requireClient(user: User | null) {
  const supabase = getSupabaseClient();
  if (!supabase || !user) {
    throw new StorageAuthError();
  }
  return { supabase, user } as const;
}

export async function loadBodyLogs(user: User | null, limit = 400): Promise<BodyLog[]> {
  if (isLocalPreviewUser(user)) {
    return readLocalBodyLogs()
      .sort((a, b) => b.logDate.localeCompare(a.logDate))
      .slice(0, limit);
  }
  const { supabase, user: authedUser } = requireClient(user);
  const { data, error } = await supabase
    .from("body_logs")
    .select(bodyLogColumns)
    .eq("user_id", authedUser.id)
    .order("plan_date", { ascending: false })
    .limit(limit);
  if (error) {
    throw error;
  }
  const rows = (data ?? []).map((row) => mapBodyLogRow(row as Record<string, unknown>));
  writeLocalBodyLogs(rows);
  return rows;
}

export async function saveBodyLog(log: BodyLog, user: User | null): Promise<BodyLog> {
  const normalized: BodyLog = {
    ...log,
    morningWeightConfirmed: log.weightKg != null && log.weightKg > 0 ? (log.morningWeightConfirmed ?? true) : null
  };
  if (isLocalPreviewUser(user)) {
    const existing = readLocalBodyLogs().filter((item) => item.logDate !== normalized.logDate);
    const next = [normalized, ...existing].sort((a, b) => b.logDate.localeCompare(a.logDate));
    writeLocalBodyLogs(next);
    return normalized;
  }
  const { supabase, user: authedUser } = requireClient(user);
  const { data, error } = await supabase
    .from("body_logs")
    .upsert(bodyLogToRow(authedUser.id, normalized), { onConflict: "user_id,plan_date" })
    .select(bodyLogColumns)
    .single();
  if (error) {
    throw error;
  }
  return mapBodyLogRow(data as Record<string, unknown>);
}

export async function deleteBodyLog(logDate: string, user: User | null): Promise<void> {
  if (isLocalPreviewUser(user)) {
    const next = readLocalBodyLogs().filter((item) => item.logDate !== logDate);
    writeLocalBodyLogs(next);
    return;
  }
  const { supabase, user: authedUser } = requireClient(user);
  const { error } = await supabase.from("body_logs").delete().eq("user_id", authedUser.id).eq("plan_date", logDate);
  if (error) {
    throw error;
  }
}
