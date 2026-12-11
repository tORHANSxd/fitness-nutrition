"use client";

import {
  deleteBodyMetric,
  listBodyMetrics,
  upsertBodyMetric,
} from "@/db/repositories/bodyMetricsRepository";
import { addDays, dateKeyInRange } from "@/lib/dateTime";

export class StorageAuthError extends Error {
  constructor() {
    super("请先登录，再保存或查看你的记录。");
    this.name = "StorageAuthError";
  }
}

export interface BodyLog {
  logDate: string; // YYYY-MM-DD (recorded_on)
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
  { key: "calfCm", label: "小腿围", unit: "cm", color: "#9A8FA6" },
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
  calfCm: "calf_cm",
};

function toNumberOrNull(value: unknown): number | null {
  if (value == null || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function mapBodyLogRow(row: Record<string, unknown>): BodyLog {
  const log: BodyLog = {
    logDate: String(row.recorded_on ?? row.plan_date ?? ""),
    morningWeightConfirmed: typeof row.morning_weight_confirmed === "boolean" ? row.morning_weight_confirmed : null,
  };
  for (const field of bodyMetricFields) {
    const snakeKey =
      field.key === "weightKg"
        ? row.fasted_weight_kg ?? row.weight_kg
        : field.key === "bodyFatPct"
          ? row.inbody_bf_pct ?? row.body_fat_pct
          : row[rowFieldByKey[field.key]];
    log[field.key] = toNumberOrNull(snakeKey);
  }
  return log;
}

export function bodyLogToRow(userId: string, log: BodyLog) {
  const validWeight = log.weightKg != null && Number.isFinite(log.weightKg) && log.weightKg > 0 ? log.weightKg : null;
  const row: Record<string, unknown> = {
    user_id: userId,
    plan_date: log.logDate,
    recorded_on: log.logDate,
    morning_weight_confirmed: validWeight ? (log.morningWeightConfirmed ?? null) : null,
  };
  for (const field of bodyMetricFields) {
    row[rowFieldByKey[field.key]] = log[field.key] ?? null;
  }
  return row;
}

export function mergeLatestBodyMetrics<T extends { weightKg: number; bodyFatPct?: number | null }>(
  profile: T,
  logs: BodyLog[],
): T {
  const newestFirst = [...logs].sort((a, b) => b.logDate.localeCompare(a.logDate));
  const latestWeight = newestFirst.find((log) => log.weightKg != null && log.weightKg > 0)?.weightKg;
  const latestBodyFat = newestFirst.find((log) => log.bodyFatPct != null && log.bodyFatPct > 0)?.bodyFatPct;
  if (latestWeight == null && latestBodyFat == null) {
    return profile;
  }
  return {
    ...profile,
    ...(latestWeight != null ? { weightKg: latestWeight } : {}),
    ...(latestBodyFat != null ? { bodyFatPct: latestBodyFat } : {}),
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

export const loadBodyLogs = listBodyMetrics;
export const saveBodyLog = upsertBodyMetric;
export const deleteBodyLog = deleteBodyMetric;
