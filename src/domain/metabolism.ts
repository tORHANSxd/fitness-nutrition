import { Temporal } from "@js-temporal/polyfill";

export type Sex = "male" | "female";
export type DayType = "training" | "rest";
export type ActivityBaseline = "sedentary" | "light" | "moderate";

export interface TrainingDayConfig {
  resistanceSets: number;
  inclinePct: number;
  speedKmh: number;
  cardioMinutes: number;
}

export interface RestDayConfig {
  inclinePct: number;
  speedKmh: number;
  cardioMinutes: number;
}

export interface CycleConfig {
  lengthDays: 8;
  anchorDate: string;
  pattern: DayType[];
  trainingDay: TrainingDayConfig;
  restDay: RestDayConfig;
}

export interface MetabolismProfile {
  birthDate: string;
  sex: Sex;
  heightCm: number;
  weightKg: number;
  bodyFatPct: number;
  biaMaleBiasCorrection: boolean;
  activityBaseline: ActivityBaseline;
  cycle: CycleConfig;
  calibrationDeltaKcal: number;
  planStartDate: string;
  lastCalibratedAt: string | null;
  lastBodyFatUpdatedAt: string | null;
}

export interface ThreeModelRmrResult {
  age: number;
  effectiveBfPct: number;
  ffmKg: number;
  mifflinStJeor: number;
  ganpule: number;
  katchMcArdle: number;
  meanRmr: number;
  rmrFloorKcal: number;
}

export interface AcsmInclineInput {
  weightKg: number;
  speedKmh: number;
  inclinePct: number;
  durationMin: number;
}

export interface AcsmInclineResult {
  speedMPerMin: number;
  grade: number;
  netVo2: number;
  grossVo2: number;
  netKcal: number;
  grossKcal: number;
  inflatedKcal: number;
  glycogenGrams: number;
}

export interface DynamicTdeeResult {
  rmr: ThreeModelRmrResult;
  neatKcal: number;
  trainingResistanceKcal: number;
  trainingCardio: AcsmInclineResult;
  restCardio: AcsmInclineResult;
  trainingTefKcal: number;
  restTefKcal: number;
  trainingTdee: number;
  restTdee: number;
  weightedAvgTdee: number;
  trainingDaysInCycle: number;
  restDaysInCycle: number;
}

export interface DayMacroTarget {
  dayType: DayType;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  rmrFloorKcal: number;
  rmrFloorApplied: boolean;
  effectiveDeficitKcal: number;
}

export interface DailyTargetsResult {
  rmr: ThreeModelRmrResult;
  tdee: DynamicTdeeResult;
  baseDeficitKcal: number;
  training: DayMacroTarget;
  rest: DayMacroTarget;
  weightedAvgTargetKcal: number;
}

export type GlycogenStatus = "abundant" | "balanced" | "tight";

export interface GlycogenLedgerResult {
  brainGrams: number;
  resistanceGrams: number;
  cardioGrams: number;
  totalBurnGrams: number;
  intakeGrams: number;
  balanceGrams: number;
  status: GlycogenStatus;
  statusLabel: string;
}

export const DEFAULT_CYCLE_PATTERN: DayType[] = [
  "training",
  "training",
  "training",
  "rest",
  "training",
  "training",
  "rest",
  "rest",
];

export const DEFAULT_METABOLISM_PROFILE: MetabolismProfile = {
  birthDate: "2002-11-07",
  sex: "male",
  heightCm: 174,
  weightKg: 88.5,
  bodyFatPct: 23.3,
  biaMaleBiasCorrection: false,
  activityBaseline: "sedentary",
  cycle: {
    lengthDays: 8,
    anchorDate: "2026-12-07",
    pattern: [...DEFAULT_CYCLE_PATTERN],
    trainingDay: {
      resistanceSets: 16,
      inclinePct: 10,
      speedKmh: 4.0,
      cardioMinutes: 20,
    },
    restDay: {
      inclinePct: 10,
      speedKmh: 4.5,
      cardioMinutes: 40,
    },
  },
  calibrationDeltaKcal: 0,
  planStartDate: "2026-12-07",
  lastCalibratedAt: null,
  lastBodyFatUpdatedAt: "2026-12-07",
};

const NEAT_FACTORS: Record<ActivityBaseline, number> = {
  sedentary: 0.15,
  light: 0.22,
  moderate: 0.3,
};

const RESISTANCE_KCAL_PER_SET = 14.7;
const TEF_MULTIPLIER = 1.1;
const CARB_CYCLE_STEP_G = 30;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function calculateExactAge(birthDate: string, asOfDate: string): number {
  const birth = Temporal.PlainDate.from(birthDate);
  const current = Temporal.PlainDate.from(asOfDate);
  const years = birth.until(current, { largestUnit: "years" }).years;
  return Math.max(0, years);
}

export function calculateEffectiveBodyFatPct(
  profile: Pick<MetabolismProfile, "bodyFatPct" | "sex" | "biaMaleBiasCorrection">,
): number {
  const adjustment = profile.biaMaleBiasCorrection && profile.sex === "male" ? 1.7 : 0;
  return round1(clamp(profile.bodyFatPct + adjustment, 3, 60));
}

export function calculateThreeModelRmr(
  profile: Pick<MetabolismProfile, "birthDate" | "sex" | "heightCm" | "weightKg" | "bodyFatPct" | "biaMaleBiasCorrection">,
  asOfDate: string,
): ThreeModelRmrResult {
  const age = calculateExactAge(profile.birthDate, asOfDate);
  const effectiveBfPct = calculateEffectiveBodyFatPct(profile);
  const weightKg = Math.max(20, profile.weightKg);
  const heightCm = Math.max(100, profile.heightCm);
  const ffmKg = weightKg * (1 - effectiveBfPct / 100);

  const mifflinStJeor = 10 * weightKg + 6.25 * heightCm - 5 * age + (profile.sex === "male" ? 5 : -161);
  const ganpuleOffset = profile.sex === "male" ? 0.4235 : 0.9708;
  const ganpule = ((0.0481 * weightKg + 0.0234 * heightCm - 0.0138 * age - ganpuleOffset) * 1000) / 4.186;
  const katchMcArdle = 370 + 21.6 * ffmKg;
  const meanRmr = (mifflinStJeor + ganpule + katchMcArdle) / 3;

  return {
    age,
    effectiveBfPct,
    ffmKg: round1(ffmKg),
    mifflinStJeor: round1(mifflinStJeor),
    ganpule: round1(ganpule),
    katchMcArdle: round1(katchMcArdle),
    meanRmr: round1(meanRmr),
    rmrFloorKcal: Math.round(meanRmr),
  };
}

export function calculateAcsmInclineNet(input: AcsmInclineInput): AcsmInclineResult {
  const weightKg = Math.max(20, input.weightKg);
  const speedKmh = Math.max(0, input.speedKmh);
  const inclinePct = Math.max(0, input.inclinePct);
  const durationMin = Math.max(0, input.durationMin);

  const speedMPerMin = (speedKmh * 1000) / 60;
  const grade = inclinePct / 100;
  // ACSM walking formula net component: excludes resting 3.5 mL/kg/min.
  const netVo2 = 0.1 * speedMPerMin + 1.8 * speedMPerMin * grade;
  const grossVo2 = netVo2 + 3.5;

  const netKcal = ((netVo2 * weightKg) / 1000) * 5 * durationMin;
  const grossKcal = ((grossVo2 * weightKg) / 1000) * 5 * durationMin;

  return {
    speedMPerMin: round1(speedMPerMin),
    grade: Math.round(grade * 1000) / 1000,
    netVo2: round1(netVo2),
    grossVo2: round1(grossVo2),
    netKcal: round1(netKcal),
    grossKcal: round1(grossKcal),
    inflatedKcal: round1(grossKcal - netKcal),
    glycogenGrams: round1((netKcal * 0.45) / 4),
  };
}

export function calculateResistanceNetKcal(sets: number): number {
  return round1(Math.max(0, sets) * RESISTANCE_KCAL_PER_SET);
}

export function calculateDynamicTdee(profile: MetabolismProfile, asOfDate: string): DynamicTdeeResult {
  const rmr = calculateThreeModelRmr(profile, asOfDate);
  const neatKcal = rmr.meanRmr * (NEAT_FACTORS[profile.activityBaseline] ?? NEAT_FACTORS.sedentary);

  const trainingResistanceKcal = calculateResistanceNetKcal(profile.cycle.trainingDay.resistanceSets);
  const trainingCardio = calculateAcsmInclineNet({
    weightKg: profile.weightKg,
    speedKmh: profile.cycle.trainingDay.speedKmh,
    inclinePct: profile.cycle.trainingDay.inclinePct,
    durationMin: profile.cycle.trainingDay.cardioMinutes,
  });
  const restCardio = calculateAcsmInclineNet({
    weightKg: profile.weightKg,
    speedKmh: profile.cycle.restDay.speedKmh,
    inclinePct: profile.cycle.restDay.inclinePct,
    durationMin: profile.cycle.restDay.cardioMinutes,
  });

  const trainingPreTef = rmr.meanRmr + neatKcal + trainingResistanceKcal + trainingCardio.netKcal;
  const restPreTef = rmr.meanRmr + neatKcal + restCardio.netKcal;

  const trainingTdee = trainingPreTef * TEF_MULTIPLIER;
  const restTdee = restPreTef * TEF_MULTIPLIER;

  const pattern = profile.cycle.pattern.length === 8 ? profile.cycle.pattern : DEFAULT_CYCLE_PATTERN;
  const trainingDaysInCycle = pattern.filter((day) => day === "training").length;
  const restDaysInCycle = pattern.length - trainingDaysInCycle;
  const weightedAvgTdee = (trainingDaysInCycle * trainingTdee + restDaysInCycle * restTdee) / pattern.length;

  return {
    rmr,
    neatKcal: round1(neatKcal),
    trainingResistanceKcal,
    trainingCardio,
    restCardio,
    trainingTefKcal: round1(trainingTdee - trainingPreTef),
    restTefKcal: round1(restTdee - restPreTef),
    trainingTdee: Math.round(trainingTdee),
    restTdee: Math.round(restTdee),
    weightedAvgTdee: Math.round(weightedAvgTdee),
    trainingDaysInCycle,
    restDaysInCycle,
  };
}

function buildDayTarget(
  dayType: DayType,
  dayTdee: number,
  proteinG: number,
  rawCarbsG: number,
  fatG: number,
  fatMinG: number,
  rmrFloorKcal: number,
): DayMacroTarget {
  let carbsG = Math.max(0, Math.round(rawCarbsG));
  let finalFatG = Math.max(fatMinG, Math.round(fatG));
  let kcal = 4 * proteinG + 4 * carbsG + 9 * finalFatG;
  let rmrFloorApplied = false;

  if (kcal < rmrFloorKcal) {
    rmrFloorApplied = true;
    const neededCarbs = Math.ceil((rmrFloorKcal - 4 * proteinG - 9 * finalFatG) / 4);
    carbsG = Math.max(carbsG, neededCarbs);
    kcal = 4 * proteinG + 4 * carbsG + 9 * finalFatG;
  }

  return {
    dayType,
    kcal,
    proteinG,
    carbsG,
    fatG: finalFatG,
    rmrFloorKcal,
    rmrFloorApplied,
    effectiveDeficitKcal: Math.round(dayTdee - kcal),
  };
}

export function calculateDailyTargets(profile: MetabolismProfile, asOfDate: string): DailyTargetsResult {
  const tdee = calculateDynamicTdee(profile, asOfDate);
  const rmr = tdee.rmr;
  const weightKg = Math.max(20, profile.weightKg);

  // Target ~0.7%/week loss -> ~7.7 kcal/kg/day deficit (~681 kcal at 88.5 kg).
  const baseDeficitKcal = Math.round(weightKg * 7.7);
  const proteinG = Math.round(1.92 * weightKg);
  const fatMinG = Math.ceil(0.6 * weightKg);
  const baseFatG = Math.max(fatMinG, Math.round(0.68 * weightKg));

  const baseAvgTarget = tdee.weightedAvgTdee - baseDeficitKcal;
  const trainingShare = tdee.trainingDaysInCycle / 8;
  const baseRestRawKcal = baseAvgTarget - CARB_CYCLE_STEP_G * 4 * trainingShare;
  const baseRestCarbsG = Math.max(0, Math.round((baseRestRawKcal - 4 * proteinG - 9 * baseFatG) / 4 / 10) * 10);

  const deltaCarbsG = Math.round(profile.calibrationDeltaKcal / 4);
  let adjustedRestCarbsG = baseRestCarbsG + deltaCarbsG;
  let adjustedFatG = baseFatG;

  if (adjustedRestCarbsG < 50 && adjustedFatG > fatMinG) {
    const fatReductionKcal = Math.min((adjustedFatG - fatMinG) * 9, (50 - adjustedRestCarbsG) * 4);
    const fatReductionG = Math.floor(fatReductionKcal / 9);
    adjustedFatG -= fatReductionG;
    adjustedRestCarbsG += Math.round((fatReductionG * 9) / 4);
  }

  const rest = buildDayTarget(
    "rest",
    tdee.restTdee,
    proteinG,
    Math.max(0, adjustedRestCarbsG),
    adjustedFatG,
    fatMinG,
    rmr.rmrFloorKcal,
  );
  const training = buildDayTarget(
    "training",
    tdee.trainingTdee,
    proteinG,
    Math.max(0, adjustedRestCarbsG + CARB_CYCLE_STEP_G),
    adjustedFatG,
    fatMinG,
    rmr.rmrFloorKcal,
  );

  const weightedAvgTargetKcal = Math.round(
    (tdee.trainingDaysInCycle * training.kcal + tdee.restDaysInCycle * rest.kcal) / 8,
  );

  return {
    rmr,
    tdee,
    baseDeficitKcal,
    training,
    rest,
    weightedAvgTargetKcal,
  };
}

export function calculateGlycogenLedger(input: {
  dayType: DayType;
  carbsIntakeG: number;
  resistanceSets: number;
  cardioNetKcal: number;
}): GlycogenLedgerResult {
  const brainGrams = 110;
  const resistanceGrams = input.dayType === "training" ? round1(Math.max(0, input.resistanceSets) * 3.5) : 0;
  const cardioGrams = round1((Math.max(0, input.cardioNetKcal) * 0.45) / 4);
  const totalBurnGrams = round1(brainGrams + resistanceGrams + cardioGrams);
  const intakeGrams = round1(Math.max(0, input.carbsIntakeG));
  const balanceGrams = round1(intakeGrams - totalBurnGrams);

  const status: GlycogenStatus = balanceGrams >= 20 ? "abundant" : balanceGrams >= -15 ? "balanced" : "tight";
  const statusLabel = status === "abundant" ? "糖原充盈" : status === "balanced" ? "糖原平衡" : "糖原偏紧";

  return {
    brainGrams,
    resistanceGrams,
    cardioGrams,
    totalBurnGrams,
    intakeGrams,
    balanceGrams,
    status,
    statusLabel,
  };
}

export function resolveCycleDayType(
  cycle: Pick<CycleConfig, "anchorDate" | "pattern">,
  dateKey: string,
): { dayIndex: number; dayNumber: number; dayType: DayType } {
  const pattern = cycle.pattern.length === 8 ? cycle.pattern : DEFAULT_CYCLE_PATTERN;
  const anchor = Temporal.PlainDate.from(cycle.anchorDate);
  const target = Temporal.PlainDate.from(dateKey);
  const diff = anchor.until(target, { largestUnit: "days" }).days;
  const dayIndex = ((diff % 8) + 8) % 8;
  return {
    dayIndex,
    dayNumber: dayIndex + 1,
    dayType: pattern[dayIndex] ?? "training",
  };
}

export function normalizeMetabolismProfile(raw: unknown): MetabolismProfile {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_METABOLISM_PROFILE,
      cycle: {
        ...DEFAULT_METABOLISM_PROFILE.cycle,
        pattern: [...DEFAULT_CYCLE_PATTERN],
        trainingDay: { ...DEFAULT_METABOLISM_PROFILE.cycle.trainingDay },
        restDay: { ...DEFAULT_METABOLISM_PROFILE.cycle.restDay },
      },
    };
  }
  const source = raw as Partial<MetabolismProfile>;
  const rawCycle = (source.cycle ?? {}) as Partial<CycleConfig>;
  const pattern =
    Array.isArray(rawCycle.pattern) &&
    rawCycle.pattern.length === 8 &&
    rawCycle.pattern.every((d) => d === "training" || d === "rest")
      ? ([...rawCycle.pattern] as DayType[])
      : [...DEFAULT_CYCLE_PATTERN];

  return {
    birthDate: typeof source.birthDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(source.birthDate)
      ? source.birthDate
      : DEFAULT_METABOLISM_PROFILE.birthDate,
    sex: source.sex === "female" ? "female" : "male",
    heightCm: typeof source.heightCm === "number" && Number.isFinite(source.heightCm) && source.heightCm >= 100
      ? source.heightCm
      : DEFAULT_METABOLISM_PROFILE.heightCm,
    weightKg: typeof source.weightKg === "number" && Number.isFinite(source.weightKg) && source.weightKg >= 20
      ? source.weightKg
      : DEFAULT_METABOLISM_PROFILE.weightKg,
    bodyFatPct: typeof source.bodyFatPct === "number" && Number.isFinite(source.bodyFatPct) && source.bodyFatPct >= 3 && source.bodyFatPct <= 60
      ? source.bodyFatPct
      : DEFAULT_METABOLISM_PROFILE.bodyFatPct,
    biaMaleBiasCorrection: Boolean(source.biaMaleBiasCorrection),
    activityBaseline:
      source.activityBaseline === "light" || source.activityBaseline === "moderate"
        ? source.activityBaseline
        : "sedentary",
    cycle: {
      lengthDays: 8,
      anchorDate: typeof rawCycle.anchorDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawCycle.anchorDate)
        ? rawCycle.anchorDate
        : DEFAULT_METABOLISM_PROFILE.cycle.anchorDate,
      pattern,
      trainingDay: {
        resistanceSets:
          typeof rawCycle.trainingDay?.resistanceSets === "number" && Number.isFinite(rawCycle.trainingDay.resistanceSets)
            ? rawCycle.trainingDay.resistanceSets
            : DEFAULT_METABOLISM_PROFILE.cycle.trainingDay.resistanceSets,
        inclinePct:
          typeof rawCycle.trainingDay?.inclinePct === "number" && Number.isFinite(rawCycle.trainingDay.inclinePct)
            ? rawCycle.trainingDay.inclinePct
            : DEFAULT_METABOLISM_PROFILE.cycle.trainingDay.inclinePct,
        speedKmh:
          typeof rawCycle.trainingDay?.speedKmh === "number" && Number.isFinite(rawCycle.trainingDay.speedKmh)
            ? rawCycle.trainingDay.speedKmh
            : DEFAULT_METABOLISM_PROFILE.cycle.trainingDay.speedKmh,
        cardioMinutes:
          typeof rawCycle.trainingDay?.cardioMinutes === "number" && Number.isFinite(rawCycle.trainingDay.cardioMinutes)
            ? rawCycle.trainingDay.cardioMinutes
            : DEFAULT_METABOLISM_PROFILE.cycle.trainingDay.cardioMinutes,
      },
      restDay: {
        inclinePct:
          typeof rawCycle.restDay?.inclinePct === "number" && Number.isFinite(rawCycle.restDay.inclinePct)
            ? rawCycle.restDay.inclinePct
            : DEFAULT_METABOLISM_PROFILE.cycle.restDay.inclinePct,
        speedKmh:
          typeof rawCycle.restDay?.speedKmh === "number" && Number.isFinite(rawCycle.restDay.speedKmh)
            ? rawCycle.restDay.speedKmh
            : DEFAULT_METABOLISM_PROFILE.cycle.restDay.speedKmh,
        cardioMinutes:
          typeof rawCycle.restDay?.cardioMinutes === "number" && Number.isFinite(rawCycle.restDay.cardioMinutes)
            ? rawCycle.restDay.cardioMinutes
            : DEFAULT_METABOLISM_PROFILE.cycle.restDay.cardioMinutes,
      },
    },
    calibrationDeltaKcal:
      typeof source.calibrationDeltaKcal === "number" && Number.isFinite(source.calibrationDeltaKcal)
        ? source.calibrationDeltaKcal
        : 0,
    planStartDate:
      typeof source.planStartDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(source.planStartDate)
        ? source.planStartDate
        : DEFAULT_METABOLISM_PROFILE.planStartDate,
    lastCalibratedAt:
      typeof source.lastCalibratedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(source.lastCalibratedAt)
        ? source.lastCalibratedAt
        : null,
    lastBodyFatUpdatedAt:
      typeof source.lastBodyFatUpdatedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(source.lastBodyFatUpdatedAt)
        ? source.lastBodyFatUpdatedAt
        : null,
  };
}
