"use client";

import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Flame,
  Footprints,
  Minus,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FoodAuditDrawer } from "@/components/FoodAuditDrawer";
import { MealPrepDrawer } from "@/components/MealPrepDrawer";
import { useApp } from "@/components/app/AppProvider";
import { evaluateCalibration } from "@/domain/calibration";
import {
  BREAKFAST_PRESET,
  MAIN_MEAL_PRESETS,
  SNACK_PRESETS,
  applyMealModifiers,
  createDefaultDailyMealRecord,
  resolveSlotPreset,
  summarizeDailyIntake,
  type DailyMealRecord,
} from "@/domain/meals";
import {
  calculateDailyTargets,
  calculateGlycogenLedger,
  resolveCycleDayType,
  type DayType,
} from "@/domain/metabolism";
import { addDays, formatDateKey } from "@/lib/dateTime";

function MacroProgressRow({
  label,
  actual,
  target,
  barClass,
  badgeClass,
}: {
  label: string;
  actual: number;
  target: number;
  barClass: string;
  badgeClass: string;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((actual / target) * 100)) : 0;
  const remaining = Math.round(target - actual);

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-xs">
        <div className="flex items-center gap-2">
          <span className={`inline-block h-2 w-2 rounded-full ${badgeClass}`} />
          <span className="font-semibold text-ink">{label}</span>
        </div>
        <div className="tabular-nums text-muted">
          <span className="font-bold text-ink">{Math.round(actual)}</span>
          <span> / {target} g</span>
          <span className="ml-2 text-[11px]">
            {remaining >= 0 ? `余 ${remaining}g` : `超 ${Math.abs(remaining)}g`}
          </span>
        </div>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-panel">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function TodayWorkspace() {
  const {
    activeFoodIssueCount,
    bodyLogs,
    engineState,
    recordMorningWeight,
    refreshTargetsFromWeight,
    today,
    upsertDailyRecord,
  } = useApp();

  const [selectedDate, setSelectedDate] = useState(today);
  const [prepDrawerOpen, setPrepDrawerOpen] = useState(false);
  const [auditDrawerOpen, setAuditDrawerOpen] = useState(false);

  const latestLoggedWeight = useMemo(() => {
    const sorted = [...bodyLogs].sort((a, b) => b.logDate.localeCompare(a.logDate));
    return sorted.find((log) => log.weightKg != null && log.weightKg > 0)?.weightKg ?? null;
  }, [bodyLogs]);

  const selectedDayWeightLog = useMemo(
    () => bodyLogs.find((item) => item.logDate === selectedDate && item.weightKg != null && item.weightKg > 0) ?? null,
    [bodyLogs, selectedDate],
  );

  const defaultStepperWeight = latestLoggedWeight ?? engineState.profile.weightKg;
  const [weightInput, setWeightInput] = useState(defaultStepperWeight.toFixed(1));

  useEffect(() => {
    setWeightInput(defaultStepperWeight.toFixed(1));
  }, [defaultStepperWeight, selectedDate]);

  // Quick custom food inline inputs
  const [customName, setCustomName] = useState("");
  const [customKcal, setCustomKcal] = useState("");
  const [customProtein, setCustomProtein] = useState("");
  const [customCarbs, setCustomCarbs] = useState("");
  const [customFat, setCustomFat] = useState("");
  const [customEatingOut, setCustomEatingOut] = useState(false);

  const profile = engineState.profile;
  const record = useMemo(
    () => engineState.dailyRecords[selectedDate] ?? createDefaultDailyMealRecord(selectedDate),
    [engineState.dailyRecords, selectedDate],
  );

  const cycleInfo = useMemo(
    () => resolveCycleDayType(profile.cycle, selectedDate),
    [profile.cycle, selectedDate],
  );
  const activeDayType: DayType = record.dayTypeOverride ?? cycleInfo.dayType;
  const isOverridden = record.dayTypeOverride != null && record.dayTypeOverride !== cycleInfo.dayType;

  const targets = useMemo(() => calculateDailyTargets(profile, selectedDate), [profile, selectedDate]);
  const dayTarget = activeDayType === "training" ? targets.training : targets.rest;
  const intake = useMemo(() => summarizeDailyIntake(record, activeDayType), [record, activeDayType]);

  const glycogen = useMemo(
    () =>
      calculateGlycogenLedger({
        dayType: activeDayType,
        carbsIntakeG: intake.carbsG > 0 ? intake.carbsG : dayTarget.carbsG,
        resistanceSets: activeDayType === "training" ? profile.cycle.trainingDay.resistanceSets : 0,
        cardioNetKcal:
          activeDayType === "training" ? targets.tdee.trainingCardio.netKcal : targets.tdee.restCardio.netKcal,
      }),
    [activeDayType, dayTarget.carbsG, intake.carbsG, profile.cycle.trainingDay.resistanceSets, targets.tdee],
  );

  const calibrationEval = useMemo(
    () =>
      evaluateCalibration({
        logs: bodyLogs
          .filter((item) => item.weightKg != null && item.weightKg > 0)
          .map((item) => ({ date: item.logDate, weightKg: item.weightKg!, bodyFatPct: item.bodyFatPct })),
        today,
        planStartDate: profile.planStartDate,
        lastCalibratedAt: profile.lastCalibratedAt,
        lastBodyFatUpdatedAt: profile.lastBodyFatUpdatedAt,
        currentRmrKcal: targets.rmr.rmrFloorKcal,
        currentRestTargetKcal: targets.rest.kcal,
      }),
    [bodyLogs, profile.lastBodyFatUpdatedAt, profile.lastCalibratedAt, profile.planStartDate, targets.rest.kcal, targets.rmr.rmrFloorKcal, today],
  );

  const remainingKcal = dayTarget.kcal - intake.kcal;
  const kcalPct = dayTarget.kcal > 0 ? Math.min(100, Math.round((intake.kcal / dayTarget.kcal) * 100)) : 0;

  function stepWeight(delta: number) {
    const parsed = Number(weightInput);
    const base = Number.isFinite(parsed) && parsed > 20 ? parsed : defaultStepperWeight;
    setWeightInput((base + delta).toFixed(1));
  }

  async function confirmMorningWeight() {
    const parsed = Number(weightInput);
    if (!Number.isFinite(parsed) || parsed < 25 || parsed > 250) return;
    await recordMorningWeight({ date: selectedDate, weightKg: parsed });
  }

  function setDayType(nextType: DayType) {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      dayTypeOverride: nextType === cycleInfo.dayType ? null : nextType,
    }));
  }

  function toggleSlot(slotKey: keyof DailyMealRecord["slots"]) {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      slots: {
        ...prev.slots,
        [slotKey]: {
          ...prev.slots[slotKey],
          checked: !prev.slots[slotKey].checked,
        },
      },
    }));
  }

  function selectMainPreset(slotKey: "lunch" | "dinner", presetId: string) {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      slots: {
        ...prev.slots,
        [slotKey]: {
          ...prev.slots[slotKey],
          presetId,
        },
      },
    }));
  }

  function toggleModifier(slotKey: keyof DailyMealRecord["slots"], field: "eatingOutMultiplier" | "hiddenOil15g") {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      slots: {
        ...prev.slots,
        [slotKey]: {
          ...prev.slots[slotKey],
          [field]: !prev.slots[slotKey][field],
        },
      },
    }));
  }

  function addCustomMeal() {
    const kcal = Number(customKcal);
    if (!customName.trim() || !Number.isFinite(kcal) || kcal <= 0) return;
    const proteinG = Number(customProtein) || 0;
    const carbsG = Number(customCarbs) || 0;
    const fatG = Number(customFat) || 0;

    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      customItems: [
        ...prev.customItems,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: customName.trim(),
          kcal: Math.round(kcal),
          proteinG: Math.round(proteinG),
          carbsG: Math.round(carbsG),
          fatG: Math.round(fatG),
          eatingOutMultiplier: customEatingOut,
          hiddenOil15g: false,
        },
      ],
    }));

    setCustomName("");
    setCustomKcal("");
    setCustomProtein("");
    setCustomCarbs("");
    setCustomFat("");
    setCustomEatingOut(false);
  }

  function removeCustomMeal(id: string) {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      customItems: prev.customItems.filter((item) => item.id !== id),
    }));
  }

  const slotConfigs: Array<{
    key: keyof DailyMealRecord["slots"];
    title: string;
    isMain: boolean;
  }> = [
    { key: "breakfast", title: "早餐 · 固定模组", isMain: false },
    { key: "snack", title: activeDayType === "training" ? "加餐 · 训练日随动" : "加餐 · 休息日随动", isMain: false },
    { key: "lunch", title: "午餐 · 标准正餐", isMain: true },
    { key: "dinner", title: "晚餐 · 标准正餐", isMain: true },
  ];

  const weightNeedsSync = latestLoggedWeight != null && Math.abs(latestLoggedWeight - profile.weightKg) >= 0.05;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 1. Top Control Strip */}
      <section className="bento-card lg:col-span-12">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-line bg-panel/60 p-1">
              <button
                type="button"
                aria-label="前一天"
                onClick={() => setSelectedDate((d) => addDays(d, -1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="px-2.5 text-sm font-semibold tabular-nums text-ink"
              >
                {selectedDate === today ? `今天 · ${formatDateKey(selectedDate, "zh-CN", { month: "numeric", day: "numeric" })}` : selectedDate}
              </button>
              <button
                type="button"
                aria-label="后一天"
                onClick={() => setSelectedDate((d) => addDays(d, 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <span className="rounded-lg border border-line bg-panel/70 px-2.5 py-1.5 text-xs font-medium tabular-nums text-muted">
              8天循环 · 第 {cycleInfo.dayNumber}/8 天
              {isOverridden ? "（已手动切换）" : ""}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-line bg-panel p-1" role="group" aria-label="今日模式切换">
              <button
                type="button"
                onClick={() => setDayType("training")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  activeDayType === "training" ? "bg-ink text-surface shadow-sm" : "text-muted hover:text-ink"
                }`}
              >
                训练日 · {targets.training.kcal} kcal
              </button>
              <button
                type="button"
                onClick={() => setDayType("rest")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                  activeDayType === "rest" ? "bg-ink text-surface shadow-sm" : "text-muted hover:text-ink"
                }`}
              >
                休息日 · {targets.rest.kcal} kcal
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPrepDrawerOpen(true)}
              className="btn-secondary text-xs"
            >
              <Scale size={14} className="text-carbs" />
              <span>备餐均分器</span>
            </button>

            <button
              type="button"
              onClick={() => setAuditDrawerOpen(true)}
              className="btn-secondary text-xs"
            >
              <ShieldCheck size={14} className={activeFoodIssueCount > 0 ? "text-protein" : "text-fat"} />
              <span>食物库体检</span>
              {activeFoodIssueCount > 0 && (
                <span className="rounded-full bg-protein px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {activeFoodIssueCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* 2. 1-Second Morning Weight Banner + Calibration Reminder */}
      <section className="lg:col-span-12 space-y-3">
        {!selectedDayWeightLog ? (
          <div className="bento-card flex flex-col gap-3 border-carbs/40 bg-carbs/[0.04] sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-ink">1 秒晨重打卡（{selectedDate === today ? "今日空腹" : selectedDate}）</p>
              <p className="text-xs text-muted">基于上次体重预填，微调后一键确认并同步目标参数</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-line bg-surface p-1">
                <button
                  type="button"
                  aria-label="减 0.1 公斤"
                  onClick={() => stepWeight(-0.1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-panel"
                >
                  <Minus size={15} />
                </button>
                <input
                  type="number"
                  step="0.1"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  aria-label="晨起体重（kg）"
                  className="w-20 bg-transparent text-center tabular-nums text-base font-bold text-ink focus:outline-none"
                />
                <span className="pr-1.5 text-xs text-muted">kg</span>
                <button
                  type="button"
                  aria-label="加 0.1 公斤"
                  onClick={() => stepWeight(0.1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-panel"
                >
                  <Plus size={15} />
                </button>
              </div>
              <button type="button" onClick={() => void confirmMorningWeight()} className="btn-primary">
                <Check size={15} />
                <span>确认晨重</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-fat/30 bg-fat/[0.06] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-fat text-white">
                <Check size={13} />
              </span>
              <span className="font-semibold text-ink tabular-nums">
                {selectedDate === today ? "今日晨重已打卡" : `${selectedDate} 体重`}：{selectedDayWeightLog.weightKg} kg
              </span>
              {calibrationEval.latest7dMean != null && (
                <span className="text-muted tabular-nums">
                  7日均重 {calibrationEval.latest7dMean} kg
                </span>
              )}
            </div>
            {weightNeedsSync && (
              <button
                type="button"
                onClick={() => void refreshTargetsFromWeight()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-semibold text-ink hover:bg-panel"
              >
                <RefreshCw size={12} />
                <span>按最新体重刷新 RMR/宏量</span>
              </button>
            )}
          </div>
        )}

        {(calibrationEval.calibrationDue || calibrationEval.bodyFatStale) && (
          <Link
            href="/body"
            className="flex items-center justify-between gap-3 rounded-2xl border border-calibration/35 bg-calibration/[0.07] px-4 py-3 text-xs transition-colors hover:bg-calibration/[0.11]"
          >
            <div className="flex items-center gap-2.5">
              <Sparkles size={16} className="shrink-0 text-calibration" />
              <div>
                <p className="font-bold text-ink">
                  {calibrationEval.calibrationDue ? calibrationEval.headline : "体脂数据已超过 21 天未更新"}
                </p>
                <p className="text-muted">
                  {calibrationEval.calibrationDue
                    ? calibrationEval.detail
                    : "建议更新一次 InBody / 体脂率，以保持 Katch-McArdle 模型精准。"}
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-calibration">
              去校准 <ArrowRight size={13} />
            </span>
          </Link>
        )}
      </section>

      {/* 3. Energy & Macros Bento Card */}
      <section className="bento-card flex flex-col justify-between gap-5 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-muted">
              {activeDayType === "training" ? "训练日预算" : "休息日预算"} · 动态 TDEE {activeDayType === "training" ? targets.tdee.trainingTdee : targets.tdee.restTdee} kcal
            </p>
            <div className="mt-1.5 flex items-baseline gap-2.5">
              <span className="tabular-nums text-4xl font-extrabold tracking-tight text-ink">
                {remainingKcal >= 0 ? remainingKcal : `+${Math.abs(remainingKcal)}`}
              </span>
              <span className="text-sm font-medium text-muted">
                {remainingKcal >= 0 ? "kcal 剩余可吃" : "kcal 超出预算"}
              </span>
            </div>
            <p className="mt-1 tabular-nums text-xs text-muted">
              已摄入 <strong className="text-ink">{intake.kcal}</strong> / 目标{" "}
              <strong className="text-ink">{dayTarget.kcal}</strong> kcal（缺口 {dayTarget.effectiveDeficitKcal} kcal）
            </p>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold tabular-nums ${
              dayTarget.rmrFloorApplied
                ? "border-guardrail/40 bg-guardrail/10 text-guardrail"
                : "border-line bg-panel/70 text-muted"
            }`}
          >
            {dayTarget.rmrFloorApplied && <AlertTriangle size={13} />}
            <span>
              RMR 安全红线 {dayTarget.rmrFloorKcal} kcal
              {dayTarget.rmrFloorApplied ? "（已触发兜底）" : ""}
            </span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-panel">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                remainingKcal < 0 ? "bg-guardrail" : "bg-ink"
              }`}
              style={{ width: `${kcalPct}%` }}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
            <MacroProgressRow
              label="蛋白质"
              actual={intake.proteinG}
              target={dayTarget.proteinG}
              barClass="bg-protein"
              badgeClass="bg-protein"
            />
            <MacroProgressRow
              label="碳水化合物"
              actual={intake.carbsG}
              target={dayTarget.carbsG}
              barClass="bg-carbs"
              badgeClass="bg-carbs"
            />
            <MacroProgressRow
              label="脂肪"
              actual={intake.fatG}
              target={dayTarget.fatG}
              barClass="bg-fat"
              badgeClass="bg-fat"
            />
          </div>
        </div>
      </section>

      {/* 4. Glycogen Ledger & Today's Session Card */}
      <section className="bento-card flex flex-col justify-between gap-4 lg:col-span-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-muted">当日糖原账本</p>
            <h2 className="mt-0.5 text-lg font-bold text-ink">
              {intake.carbsG > 0 ? "实测摄入 vs 消耗" : "计划碳水 vs 消耗"}
            </h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              glycogen.status === "abundant"
                ? "bg-fat/15 text-fat"
                : glycogen.status === "balanced"
                  ? "bg-carbs/15 text-carbs"
                  : "bg-guardrail/15 text-guardrail"
            }`}
          >
            {glycogen.statusLabel}（{glycogen.balanceGrams >= 0 ? `+${glycogen.balanceGrams}` : glycogen.balanceGrams} g）
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">大脑基础耗糖</p>
            <p className="mt-1 tabular-nums text-base font-bold text-ink">{glycogen.brainGrams} g</p>
          </div>
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">抗阻糖原消耗</p>
            <p className="mt-1 tabular-nums text-base font-bold text-ink">{glycogen.resistanceGrams} g</p>
          </div>
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">爬坡糖原 (45%)</p>
            <p className="mt-1 tabular-nums text-base font-bold text-ink">{glycogen.cardioGrams} g</p>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-panel/60 p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-ink flex items-center gap-1.5">
              {activeDayType === "training" ? <Dumbbell size={14} className="text-protein" /> : <Footprints size={14} className="text-carbs" />}
              {activeDayType === "training" ? "今日训练处方（净消耗）" : "今日主动恢复（净消耗）"}
            </span>
            <span className="tabular-nums font-bold text-ink">
              {activeDayType === "training"
                ? `${Math.round(targets.tdee.trainingResistanceKcal + targets.tdee.trainingCardio.netKcal)} kcal`
                : `${Math.round(targets.tdee.restCardio.netKcal)} kcal`}
            </span>
          </div>
          <p className="text-muted tabular-nums">
            {activeDayType === "training"
              ? `${profile.cycle.trainingDay.resistanceSets} 组抗阻 (~${Math.round(targets.tdee.trainingResistanceKcal)} kcal) + ${profile.cycle.trainingDay.cardioMinutes} min 爬坡 ${profile.cycle.trainingDay.inclinePct}% / ${profile.cycle.trainingDay.speedKmh} km/h (~${Math.round(targets.tdee.trainingCardio.netKcal)} kcal)`
              : `${profile.cycle.restDay.cardioMinutes} min 爬坡 ${profile.cycle.restDay.inclinePct}% / ${profile.cycle.restDay.speedKmh} km/h (ACSM 净消耗，已剔除静息)`}
          </p>
        </div>
      </section>

      {/* 5. Modular Meal Check-In Grid */}
      <section className="lg:col-span-12 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink">模块化餐卡一键打卡</h2>
            <p className="text-xs text-muted">勾选即记入当日摄入（{intake.checkedCount}/4 餐已完成），支持外食误差一键修正</p>
          </div>
          <div className="text-xs text-muted tabular-nums">
            加餐已随日型自动切换为：
            <strong className="ml-1 text-ink">
              {activeDayType === "training" ? SNACK_PRESETS.training.name : SNACK_PRESETS.rest.name}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {slotConfigs.map(({ key, title, isMain }) => {
            const slot = record.slots[key];
            const preset = resolveSlotPreset(key, slot.presetId, activeDayType);
            const adjusted = applyMealModifiers(preset, slot);

            return (
              <article
                key={key}
                className={`bento-card flex flex-col justify-between gap-3 transition-colors ${
                  slot.checked ? "border-fat/45 bg-fat/[0.03]" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</p>
                    <h3 className="mt-0.5 truncate text-base font-bold text-ink">{preset.name}</h3>
                    <p className="mt-0.5 text-xs text-muted">{preset.subtitle}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleSlot(key)}
                    aria-pressed={slot.checked}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                      slot.checked
                        ? "border-fat bg-fat text-white"
                        : "border-line bg-panel text-ink hover:bg-raised"
                    }`}
                  >
                    <Check size={14} />
                    <span>{slot.checked ? "已打卡" : "打卡"}</span>
                  </button>
                </div>

                {isMain && (
                  <div className="flex flex-wrap gap-1.5">
                    {MAIN_MEAL_PRESETS.map((option) => {
                      const active = option.id === preset.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => selectMainPreset(key as "lunch" | "dinner", option.id)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                            active
                              ? "border-ink bg-ink text-surface"
                              : "border-line bg-panel/70 text-muted hover:text-ink"
                          }`}
                        >
                          {option.name.replace("杂粮饭", "")}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <div className="flex items-center gap-2.5 tabular-nums text-xs">
                    <span className="font-bold text-ink">{adjusted.kcal} kcal</span>
                    <span className="text-protein">P {adjusted.proteinG}g</span>
                    <span className="text-carbs">C {adjusted.carbsG}g</span>
                    <span className="text-fat">F {adjusted.fatG}g</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleModifier(key, "eatingOutMultiplier")}
                      aria-pressed={slot.eatingOutMultiplier}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                        slot.eatingOutMultiplier
                          ? "border-protein bg-protein/15 text-protein"
                          : "border-line bg-panel/70 text-muted hover:text-ink"
                      }`}
                    >
                      外食 ×1.18
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleModifier(key, "hiddenOil15g")}
                      aria-pressed={slot.hiddenOil15g}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                        slot.hiddenOil15g
                          ? "border-calibration bg-calibration/15 text-calibration"
                          : "border-line bg-panel/70 text-muted hover:text-ink"
                      }`}
                    >
                      +15g 隐形油
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Inline Custom Quick Add */}
        <div className="bento-card space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame size={15} className="text-protein" />
              <h3 className="text-sm font-bold text-ink">临时加餐 / 自由补录</h3>
            </div>
            <span className="text-xs text-muted">仅填名称和热量即可，无需录入调料或绿叶菜</span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            <input
              type="text"
              placeholder="餐食名称（如 拿铁/蛋白棒）"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="field col-span-2"
            />
            <input
              type="number"
              placeholder="热量 kcal"
              value={customKcal}
              onChange={(e) => setCustomKcal(e.target.value)}
              className="field tabular-nums"
            />
            <input
              type="number"
              placeholder="蛋白 g (可选)"
              value={customProtein}
              onChange={(e) => setCustomProtein(e.target.value)}
              className="field tabular-nums"
            />
            <input
              type="number"
              placeholder="碳水 g (可选)"
              value={customCarbs}
              onChange={(e) => setCustomCarbs(e.target.value)}
              className="field tabular-nums"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                placeholder="脂肪 g"
                value={customFat}
                onChange={(e) => setCustomFat(e.target.value)}
                className="field tabular-nums"
              />
              <button
                type="button"
                onClick={addCustomMeal}
                className="btn-primary shrink-0 px-3"
                aria-label="添加记录"
              >
                <Plus size={15} />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted">
              <input
                type="checkbox"
                checked={customEatingOut}
                onChange={(e) => setCustomEatingOut(e.target.checked)}
                className="rounded border-line"
              />
              <span>附带外食 ×1.18 热量修正</span>
            </label>
          </div>

          {record.customItems.length > 0 && (
            <div className="divide-y divide-line rounded-xl border border-line bg-panel/40">
              {record.customItems.map((item) => {
                const adjusted = applyMealModifiers(item, item);
                return (
                  <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-ink">{item.name}</span>
                      {item.eatingOutMultiplier && (
                        <span className="ml-2 rounded bg-protein/15 px-1.5 py-0.5 text-[10px] font-semibold text-protein">
                          外食 ×1.18
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="font-bold text-ink">{adjusted.kcal} kcal</span>
                      <span className="hidden text-muted sm:inline">
                        P {adjusted.proteinG} / C {adjusted.carbsG} / F {adjusted.fatG}
                      </span>
                      <button
                        type="button"
                        aria-label={`删除 ${item.name}`}
                        onClick={() => removeCustomMeal(item.id)}
                        className="rounded-lg p-1 text-muted hover:bg-panel hover:text-guardrail"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <MealPrepDrawer open={prepDrawerOpen} onClose={() => setPrepDrawerOpen(false)} />
      <FoodAuditDrawer open={auditDrawerOpen} onClose={() => setAuditDrawerOpen(false)} />
    </div>
  );
}
