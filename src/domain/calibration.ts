import { addDays, daysBetween } from "@/lib/dateTime";
import type { MetabolismProfile } from "./metabolism";

export interface WeightPoint {
  date: string;
  weightKg: number;
  bodyFatPct?: number | null;
}

export interface WeightTrendPoint {
  date: string;
  weightKg: number;
  rolling7dMean: number;
  ema7d: number;
  bodyFatPct: number | null;
}

export type CalibrationAction = "decrease_150" | "increase_150" | "maintain" | "water_week" | "insufficient_data";

export interface CalibrationEvaluation {
  status: CalibrationAction;
  latestDate: string | null;
  latestWeightKg: number | null;
  latest7dMean: number | null;
  baseline7dMean: number | null;
  spanDays: number;
  targetWeeklyLossKg: number | null;
  actualWeeklyLossKg: number | null;
  actualWeeklyLossPct: number | null;
  daysSinceLastCalibration: number;
  daysUntilNextCalibration: number;
  daysSinceBodyFatUpdate: number | null;
  calibrationDue: boolean;
  bodyFatStale: boolean;
  suggestedDeltaKcal: -150 | 0 | 150;
  willHitRmrFloor: boolean;
  muscleLossRisk: boolean;
  headline: string;
  detail: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function calculateWeightTrend(logs: WeightPoint[]): WeightTrendPoint[] {
  const valid = logs
    .filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && Number.isFinite(entry.weightKg) && entry.weightKg > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const alpha = 0.25;
  let prevEma = 0;

  return valid.map((point, index) => {
    const windowPoints = valid.filter((candidate) => {
      const diff = daysBetween(candidate.date, point.date);
      return diff >= 0 && diff <= 6;
    });
    const rolling7dMean =
      windowPoints.reduce((sum, item) => sum + item.weightKg, 0) / Math.max(1, windowPoints.length);
    const ema7d = index === 0 ? point.weightKg : alpha * point.weightKg + (1 - alpha) * prevEma;
    prevEma = ema7d;

    return {
      date: point.date,
      weightKg: round2(point.weightKg),
      rolling7dMean: round2(rolling7dMean),
      ema7d: round2(ema7d),
      bodyFatPct: point.bodyFatPct != null && Number.isFinite(point.bodyFatPct) ? round2(point.bodyFatPct) : null,
    };
  });
}

export function evaluateCalibration(input: {
  logs: WeightPoint[];
  today: string;
  planStartDate: string;
  lastCalibratedAt: string | null;
  lastBodyFatUpdatedAt: string | null;
  currentRmrKcal: number;
  currentRestTargetKcal: number;
}): CalibrationEvaluation {
  const trend = calculateWeightTrend(input.logs);
  const referenceStart = input.lastCalibratedAt ?? input.planStartDate;
  const daysSinceLastCalibration = Math.max(0, daysBetween(referenceStart, input.today));
  const daysUntilNextCalibration = Math.max(0, 14 - daysSinceLastCalibration);

  const latestBfEntry = [...trend].reverse().find((item) => item.bodyFatPct != null);
  const lastBfDate = latestBfEntry?.date ?? input.lastBodyFatUpdatedAt;
  const daysSinceBodyFatUpdate = lastBfDate ? Math.max(0, daysBetween(lastBfDate, input.today)) : null;
  const bodyFatStale = daysSinceBodyFatUpdate != null && daysSinceBodyFatUpdate >= 21;

  const waterWeekCutoff = addDays(input.planStartDate, 7);
  const postWaterTrend = trend.filter((point) => point.date >= waterWeekCutoff);
  const latestPoint = trend.at(-1) ?? null;

  if (daysBetween(input.planStartDate, input.today) < 7 && trend.length > 0) {
    return {
      status: "water_week",
      latestDate: latestPoint?.date ?? null,
      latestWeightKg: latestPoint?.weightKg ?? null,
      latest7dMean: latestPoint?.rolling7dMean ?? null,
      baseline7dMean: null,
      spanDays: Math.max(0, daysBetween(input.planStartDate, input.today)),
      targetWeeklyLossKg: latestPoint ? round2(latestPoint.rolling7dMean * 0.007) : null,
      actualWeeklyLossKg: null,
      actualWeeklyLossPct: null,
      daysSinceLastCalibration,
      daysUntilNextCalibration,
      daysSinceBodyFatUpdate,
      calibrationDue: false,
      bodyFatStale,
      suggestedDeltaKcal: 0,
      willHitRmrFloor: false,
      muscleLossRisk: false,
      headline: "首周水分波动期 · 暂不校准",
      detail: "减脂第 1 周主要反映糖原与水分变化，系统会在第 8 天起纳入趋势并满 14 天后开启校准。",
    };
  }

  if (postWaterTrend.length < 2) {
    return {
      status: "insufficient_data",
      latestDate: latestPoint?.date ?? null,
      latestWeightKg: latestPoint?.weightKg ?? null,
      latest7dMean: latestPoint?.rolling7dMean ?? null,
      baseline7dMean: null,
      spanDays: 0,
      targetWeeklyLossKg: latestPoint ? round2(latestPoint.rolling7dMean * 0.007) : null,
      actualWeeklyLossKg: null,
      actualWeeklyLossPct: null,
      daysSinceLastCalibration,
      daysUntilNextCalibration,
      daysSinceBodyFatUpdate,
      calibrationDue: false,
      bodyFatStale,
      suggestedDeltaKcal: 0,
      willHitRmrFloor: false,
      muscleLossRisk: false,
      headline: "持续记录晨重以建立 7 日均线",
      detail: "跳过首周水分期后至少需要跨越 14 天（建议每周 ≥4 次晨重）才能反推真实周减重速率。",
    };
  }

  const latestPost = postWaterTrend.at(-1)!;
  const targetAnchorDate = addDays(latestPost.date, -14);
  const baselinePoint =
    postWaterTrend.reduce((best, candidate) => {
      const bestDist = Math.abs(daysBetween(best.date, targetAnchorDate));
      const candDist = Math.abs(daysBetween(candidate.date, targetAnchorDate));
      return candDist < bestDist ? candidate : best;
    }, postWaterTrend[0]) ?? postWaterTrend[0];

  const spanDays = Math.max(0, daysBetween(baselinePoint.date, latestPost.date));
  if (spanDays < 14) {
    return {
      status: "insufficient_data",
      latestDate: latestPost.date,
      latestWeightKg: latestPost.weightKg,
      latest7dMean: latestPost.rolling7dMean,
      baseline7dMean: baselinePoint.rolling7dMean,
      spanDays,
      targetWeeklyLossKg: round2(latestPost.rolling7dMean * 0.007),
      actualWeeklyLossKg: null,
      actualWeeklyLossPct: null,
      daysSinceLastCalibration,
      daysUntilNextCalibration,
      daysSinceBodyFatUpdate,
      calibrationDue: false,
      bodyFatStale,
      suggestedDeltaKcal: 0,
      willHitRmrFloor: false,
      muscleLossRisk: false,
      headline: `正在积累 14 天趋势（已跨越 ${spanDays} 天）`,
      detail: "再积累几天有效晨重后即可生成 14 天均值对比与热量校准建议。",
    };
  }

  const weeks = spanDays / 7;
  const actualWeeklyLossKg = round2((baselinePoint.rolling7dMean - latestPost.rolling7dMean) / weeks);
  const actualWeeklyLossPct = round2((actualWeeklyLossKg / baselinePoint.rolling7dMean) * 100);
  const targetWeeklyLossKg = round2(latestPost.rolling7dMean * 0.007);
  const calibrationDue = daysSinceLastCalibration >= 14;

  if (actualWeeklyLossPct < 0.45) {
    const willHitRmrFloor = input.currentRestTargetKcal - 150 < input.currentRmrKcal;
    return {
      status: "decrease_150",
      latestDate: latestPost.date,
      latestWeightKg: latestPost.weightKg,
      latest7dMean: latestPost.rolling7dMean,
      baseline7dMean: baselinePoint.rolling7dMean,
      spanDays,
      targetWeeklyLossKg,
      actualWeeklyLossKg,
      actualWeeklyLossPct,
      daysSinceLastCalibration,
      daysUntilNextCalibration,
      daysSinceBodyFatUpdate,
      calibrationDue,
      bodyFatStale,
      suggestedDeltaKcal: -150,
      willHitRmrFloor,
      muscleLossRisk: false,
      headline: calibrationDue ? "建议下调 150 kcal（减重速率偏慢）" : "减重速率偏慢（未满 14 天校准周期）",
      detail: willHitRmrFloor
        ? `当前 7 日均重周降幅 ${actualWeeklyLossPct}%（< 0.45%），但休息日目标已接近 RMR 红线（${input.currentRmrKcal} kcal），下调将被硬性红线截断。`
        : `当前 7 日均重周降幅 ${actualWeeklyLossPct}%（低于目标下限 0.45%），建议从碳水温和下调 150 kcal。`,
    };
  }

  if (actualWeeklyLossPct > 1.0) {
    return {
      status: "increase_150",
      latestDate: latestPost.date,
      latestWeightKg: latestPost.weightKg,
      latest7dMean: latestPost.rolling7dMean,
      baseline7dMean: baselinePoint.rolling7dMean,
      spanDays,
      targetWeeklyLossKg,
      actualWeeklyLossKg,
      actualWeeklyLossPct,
      daysSinceLastCalibration,
      daysUntilNextCalibration,
      daysSinceBodyFatUpdate,
      calibrationDue,
      bodyFatStale,
      suggestedDeltaKcal: 150,
      willHitRmrFloor: false,
      muscleLossRisk: true,
      headline: "掉肌预警：建议上调 +150 kcal 碳水",
      detail: `当前 7 日均重周降幅 ${actualWeeklyLossPct}%（> 1.0%/周），减重过快易损失瘦体重与训练表现，建议加回 150 kcal 碳水。`,
    };
  }

  return {
    status: "maintain",
    latestDate: latestPost.date,
    latestWeightKg: latestPost.weightKg,
    latest7dMean: latestPost.rolling7dMean,
    baseline7dMean: baselinePoint.rolling7dMean,
    spanDays,
    targetWeeklyLossKg,
    actualWeeklyLossKg,
    actualWeeklyLossPct,
    daysSinceLastCalibration,
    daysUntilNextCalibration,
    daysSinceBodyFatUpdate,
    calibrationDue,
    bodyFatStale,
    suggestedDeltaKcal: 0,
    willHitRmrFloor: false,
    muscleLossRisk: false,
    headline: "减重速率处于黄金区间（0.45% ~ 1.0%/周）",
    detail: `当前 7 日均重周降幅 ${actualWeeklyLossPct}%（目标 0.7%/周），保持当前热量与训练节奏即可。`,
  };
}

export function applyCalibrationStep(
  profile: MetabolismProfile,
  deltaKcal: number,
  today: string,
): MetabolismProfile {
  return {
    ...profile,
    calibrationDeltaKcal: profile.calibrationDeltaKcal + deltaKcal,
    lastCalibratedAt: today,
  };
}
