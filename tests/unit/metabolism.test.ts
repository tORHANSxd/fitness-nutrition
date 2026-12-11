import { describe, expect, it } from "vitest";
import {
  DEFAULT_METABOLISM_PROFILE,
  calculateAcsmInclineNet,
  calculateDailyTargets,
  calculateDynamicTdee,
  calculateEffectiveBodyFatPct,
  calculateExactAge,
  calculateGlycogenLedger,
  calculateResistanceNetKcal,
  calculateThreeModelRmr,
  resolveCycleDayType,
} from "@/domain/metabolism";

describe("metabolism domain engine", () => {
  it("calculates exact dynamic age from birthDate across birthday boundaries", () => {
    expect(calculateExactAge("2002-11-07", "2026-11-06")).toBe(23);
    expect(calculateExactAge("2002-11-07", "2026-11-07")).toBe(24);
    expect(calculateExactAge("2002-11-07", "2026-12-11")).toBe(24);
  });

  it("computes 3-model RMR mean (~1835 kcal) and optional +1.7% BIA male bias correction", () => {
    const baseRmr = calculateThreeModelRmr(DEFAULT_METABOLISM_PROFILE, "2026-12-11");
    expect(baseRmr.age).toBe(24);
    expect(baseRmr.effectiveBfPct).toBe(23.3);
    expect(baseRmr.ffmKg).toBeCloseTo(67.9, 1);
    expect(baseRmr.mifflinStJeor).toBeCloseTo(1857.5, 1);
    expect(baseRmr.ganpule).toBeCloseTo(1809.3, 1);
    expect(baseRmr.katchMcArdle).toBeCloseTo(1836.2, 1);
    expect(baseRmr.meanRmr).toBeGreaterThan(1830);
    expect(baseRmr.meanRmr).toBeLessThan(1840);

    const correctedProfile = { ...DEFAULT_METABOLISM_PROFILE, biaMaleBiasCorrection: true };
    expect(calculateEffectiveBodyFatPct(correctedProfile)).toBe(25);
    const correctedRmr = calculateThreeModelRmr(correctedProfile, "2026-12-11");
    expect(correctedRmr.ffmKg).toBeLessThan(baseRmr.ffmKg);
    expect(correctedRmr.katchMcArdle).toBeLessThan(baseRmr.katchMcArdle);
  });

  it("computes ACSM incline net VO2 & net kcal excluding resting 3.5 mL/kg/min", () => {
    const trainingCardio = calculateAcsmInclineNet({
      weightKg: 88.5,
      speedKmh: 4.0,
      inclinePct: 10,
      durationMin: 20,
    });
    expect(trainingCardio.speedMPerMin).toBeCloseTo(66.7, 1);
    expect(trainingCardio.netVo2).toBeCloseTo(18.7, 1);
    expect(trainingCardio.grossVo2).toBeCloseTo(22.2, 1);
    expect(trainingCardio.netKcal).toBeCloseTo(165.2, 0);
    expect(trainingCardio.inflatedKcal).toBeGreaterThan(30);

    const restCardio = calculateAcsmInclineNet({
      weightKg: 88.5,
      speedKmh: 4.5,
      inclinePct: 10,
      durationMin: 40,
    });
    expect(restCardio.netVo2).toBeCloseTo(21.0, 1);
    expect(restCardio.netKcal).toBeCloseTo(371.7, 0);
  });

  it("computes resistance net kcal and 8-day weighted TDEE (~2750 kcal/day)", () => {
    expect(calculateResistanceNetKcal(16)).toBeCloseTo(235.2, 1);
    const tdee = calculateDynamicTdee(DEFAULT_METABOLISM_PROFILE, "2026-12-11");
    expect(tdee.trainingDaysInCycle).toBe(5);
    expect(tdee.restDaysInCycle).toBe(3);
    expect(tdee.weightedAvgTdee).toBeGreaterThanOrEqual(2740);
    expect(tdee.weightedAvgTdee).toBeLessThanOrEqual(2760);
  });

  it("balances seed macro targets to 2100 kcal (training) and 1980 kcal (rest) with +30g carb cycle", () => {
    const targets = calculateDailyTargets(DEFAULT_METABOLISM_PROFILE, "2026-12-11");
    expect(targets.baseDeficitKcal).toBeGreaterThanOrEqual(650);
    expect(targets.baseDeficitKcal).toBeLessThanOrEqual(700);
    expect(targets.training.proteinG).toBe(170);
    expect(targets.training.fatG).toBe(60);
    expect(targets.training.carbsG).toBe(220);
    expect(targets.training.kcal).toBe(2100);

    expect(targets.rest.proteinG).toBe(170);
    expect(targets.rest.fatG).toBe(60);
    expect(targets.rest.carbsG).toBe(190);
    expect(targets.rest.kcal).toBe(1980);
    expect(targets.training.carbsG - targets.rest.carbsG).toBe(30);
    expect(targets.training.rmrFloorApplied).toBe(false);
    expect(targets.rest.rmrFloorApplied).toBe(false);
  });

  it("enforces hard RMR floor guardrail and 0.6 g/kg fat floor under extreme negative calibration", () => {
    const extremeProfile = {
      ...DEFAULT_METABOLISM_PROFILE,
      calibrationDeltaKcal: -900,
    };
    const targets = calculateDailyTargets(extremeProfile, "2026-12-11");
    expect(targets.rest.rmrFloorApplied).toBe(true);
    expect(targets.rest.kcal).toBeGreaterThanOrEqual(targets.rmr.rmrFloorKcal);
    expect(targets.rest.fatG).toBeGreaterThanOrEqual(Math.ceil(0.6 * extremeProfile.weightKg));
  });

  it("calculates glycogen ledger status accurately for training vs rest days", () => {
    const trainingAbundant = calculateGlycogenLedger({
      dayType: "training",
      carbsIntakeG: 220,
      resistanceSets: 16,
      cardioNetKcal: 165.2,
    });
    expect(trainingAbundant.brainGrams).toBe(110);
    expect(trainingAbundant.resistanceGrams).toBe(56);
    expect(trainingAbundant.cardioGrams).toBeCloseTo(18.6, 1);
    expect(trainingAbundant.status).toBe("abundant");
    expect(trainingAbundant.statusLabel).toBe("糖原充盈");

    const tightLedger = calculateGlycogenLedger({
      dayType: "training",
      carbsIntakeG: 140,
      resistanceSets: 16,
      cardioNetKcal: 165.2,
    });
    expect(tightLedger.status).toBe("tight");
    expect(tightLedger.statusLabel).toBe("糖原偏紧");
  });

  it("resolves 8-day cycle day types consistently across positive and negative offsets", () => {
    const cycle = DEFAULT_METABOLISM_PROFILE.cycle;
    expect(resolveCycleDayType(cycle, "2026-12-07")).toEqual({ dayIndex: 0, dayNumber: 1, dayType: "training" });
    expect(resolveCycleDayType(cycle, "2026-12-10")).toEqual({ dayIndex: 3, dayNumber: 4, dayType: "rest" });
    expect(resolveCycleDayType(cycle, "2026-12-15")).toEqual({ dayIndex: 0, dayNumber: 1, dayType: "training" });
    expect(resolveCycleDayType(cycle, "2026-12-06")).toEqual({ dayIndex: 7, dayNumber: 8, dayType: "rest" });
  });
});
