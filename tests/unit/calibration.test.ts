import { describe, expect, it } from "vitest";
import { applyCalibrationStep, calculateWeightTrend, evaluateCalibration, type WeightPoint } from "@/domain/calibration";
import { DEFAULT_METABOLISM_PROFILE } from "@/domain/metabolism";
import { addDays } from "@/lib/dateTime";

function buildSeries(startDate: string, weights: number[]): WeightPoint[] {
  return weights.map((weightKg, idx) => ({
    date: addDays(startDate, idx),
    weightKg,
  }));
}

describe("body weight trend & 14-day calibration engine", () => {
  it("computes 7-day rolling mean and EMA7 smoothly", () => {
    const logs = buildSeries("2026-11-01", [89.0, 88.8, 88.9, 88.6, 88.5, 88.4, 88.3, 88.2]);
    const trend = calculateWeightTrend(logs);
    expect(trend).toHaveLength(8);
    expect(trend[0].rolling7dMean).toBe(89);
    // Day 7 (index 6) rolling mean averages days 0..6
    const expectedDay7 = (89 + 88.8 + 88.9 + 88.6 + 88.5 + 88.4 + 88.3) / 7;
    expect(trend[6].rolling7dMean).toBeCloseTo(expectedDay7, 2);
    expect(trend[7].ema7d).toBeLessThan(trend[0].ema7d);
  });

  it("ignores first-week water loss phase when evaluating calibration", () => {
    const logs = buildSeries("2026-12-01", [89.5, 89.0, 88.6, 88.3, 88.1]);
    const evalResult = evaluateCalibration({
      logs,
      today: "2026-12-05",
      planStartDate: "2026-12-01",
      lastCalibratedAt: null,
      lastBodyFatUpdatedAt: "2026-12-01",
      currentRmrKcal: 1834,
      currentRestTargetKcal: 1980,
    });
    expect(evalResult.status).toBe("water_week");
    expect(evalResult.calibrationDue).toBe(false);
  });

  it("recommends -150 kcal when 14-day weekly loss rate is below 0.45%", () => {
    // 7 days water week (Nov 1..7) + 21 days very slow loss (~0.15%/wk)
    const weights = [
      89.2, 88.9, 88.7, 88.6, 88.5, 88.5, 88.5,
      88.5, 88.5, 88.4, 88.4, 88.4, 88.4, 88.4,
      88.3, 88.3, 88.3, 88.2, 88.2, 88.2, 88.2,
      88.2, 88.2, 88.1, 88.1, 88.1, 88.1, 88.1,
    ];
    const evalResult = evaluateCalibration({
      logs: buildSeries("2026-11-01", weights),
      today: "2026-11-28",
      planStartDate: "2026-11-01",
      lastCalibratedAt: null,
      lastBodyFatUpdatedAt: "2026-11-01",
      currentRmrKcal: 1834,
      currentRestTargetKcal: 1980,
    });
    expect(evalResult.status).toBe("decrease_150");
    expect(evalResult.suggestedDeltaKcal).toBe(-150);
    expect(evalResult.calibrationDue).toBe(true);
    expect(evalResult.bodyFatStale).toBe(true);
    expect(evalResult.willHitRmrFloor).toBe(true);

    const higherTargetResult = evaluateCalibration({
      logs: buildSeries("2026-11-01", weights),
      today: "2026-11-28",
      planStartDate: "2026-11-01",
      lastCalibratedAt: null,
      lastBodyFatUpdatedAt: "2026-11-01",
      currentRmrKcal: 1834,
      currentRestTargetKcal: 2050,
    });
    expect(higherTargetResult.willHitRmrFloor).toBe(false);
  });

  it("flags muscle loss risk and recommends +150 kcal when loss exceeds 1.0%/week", () => {
    const weights = [
      90.0, 89.5, 89.0, 88.8, 88.6, 88.5, 88.4,
      88.2, 88.0, 87.8, 87.6, 87.4, 87.2, 87.0,
      86.8, 86.6, 86.4, 86.2, 86.0, 85.8, 85.6,
      85.4, 85.2, 85.0, 84.8, 84.6, 84.4, 84.2,
    ];
    const evalResult = evaluateCalibration({
      logs: buildSeries("2026-11-01", weights),
      today: "2026-11-28",
      planStartDate: "2026-11-01",
      lastCalibratedAt: null,
      lastBodyFatUpdatedAt: "2026-11-20",
      currentRmrKcal: 1834,
      currentRestTargetKcal: 1980,
    });
    expect(evalResult.status).toBe("increase_150");
    expect(evalResult.suggestedDeltaKcal).toBe(150);
    expect(evalResult.muscleLossRisk).toBe(true);
    expect(evalResult.bodyFatStale).toBe(false);
  });

  it("maintains target when loss rate sits inside 0.45% - 1.0%/week and updates calibration timestamp", () => {
    // ~0.6 kg/week (~0.68%/week)
    const weights = Array.from({ length: 28 }, (_, idx) => Number((89.0 - idx * 0.085).toFixed(2)));
    const evalResult = evaluateCalibration({
      logs: buildSeries("2026-11-01", weights),
      today: "2026-11-28",
      planStartDate: "2026-11-01",
      lastCalibratedAt: null,
      lastBodyFatUpdatedAt: "2026-11-20",
      currentRmrKcal: 1834,
      currentRestTargetKcal: 1980,
    });
    expect(evalResult.status).toBe("maintain");
    expect(evalResult.suggestedDeltaKcal).toBe(0);

    const updated = applyCalibrationStep(DEFAULT_METABOLISM_PROFILE, -150, "2026-11-28");
    expect(updated.calibrationDeltaKcal).toBe(-150);
    expect(updated.lastCalibratedAt).toBe("2026-11-28");
  });
});
