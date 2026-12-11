"use client";

import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dumbbell,
  Flame,
  Footprints,
  History,
  Lock,
  LockOpen,
  Minus,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DateRecordPickerModal } from "@/components/DateRecordPickerModal";
import { FoodAuditDrawer } from "@/components/FoodAuditDrawer";
import { FoodPickerModal } from "@/components/FoodPickerModal";
import { MealPrepDrawer } from "@/components/MealPrepDrawer";
import { useApp } from "@/components/app/AppProvider";
import { evaluateCalibration } from "@/domain/calibration";
import { WEIGHT_BASIS_LABELS, type CatalogFoodItem, type FoodWeightBasis } from "@/domain/globalFoods";
import {
  applyMealModifiers,
  calculateItemMacros,
  calculateMealSectionMacros,
  canToggleRawCooked,
  createDefaultDailyMealRecord,
  createDefaultMealSections,
  createMealFoodItem,
  fromDisplayWeightGrams,
  resolveCookedRawRatio,
  solveMealGrams,
  summarizeDailyIntake,
  toDisplayWeightGrams,
  type DailyMealRecord,
  type DailyMealSection,
  type MealFoodItem,
  type WeightDisplayBasis,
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
    foodOverrides,
    globalFoods,
    preferences,
    recordMorningWeight,
    refreshTargetsFromWeight,
    today,
    upsertDailyRecord,
    userFoods,
  } = useApp();

  const [selectedDate, setSelectedDate] = useState(today);
  const [calendarModalMode, setCalendarModalMode] = useState<"select" | "copy" | null>(null);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [prepDrawerOpen, setPrepDrawerOpen] = useState(false);
  const [auditDrawerOpen, setAuditDrawerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<
    | { mode: "add"; mealId: string }
    | { mode: "replace"; mealId: string; itemId: string; currentItem: MealFoodItem }
    | null
  >(null);
  const [globalWeightDisplay, setGlobalWeightDisplay] = useState<"native" | WeightDisplayBasis>("native");
  const [itemWeightDisplay, setItemWeightDisplay] = useState<Record<string, WeightDisplayBasis>>({});
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [undoMeals, setUndoMeals] = useState<DailyMealSection[] | null>(null);
  const [actionHint, setActionHint] = useState<string | null>(null);

  const foodLookupById = useMemo(() => {
    const map = new Map<string, CatalogFoodItem>();
    for (const food of [...globalFoods, ...userFoods, ...foodOverrides]) {
      map.set(food.id, food);
      if (food.baseFoodId) {
        map.set(food.baseFoodId, food);
      }
    }
    return map;
  }, [foodOverrides, globalFoods, userFoods]);

  const bodyLogDates = useMemo(
    () => new Set(bodyLogs.filter((b) => b.weightKg != null && b.weightKg > 0).map((b) => b.logDate)),
    [bodyLogs],
  );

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

  useEffect(() => {
    setUndoMeals(null);
    setActionHint(null);
    setPickerTarget(null);
    setExpandedItemId(null);
  }, [selectedDate]);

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
  const intake = useMemo(() => summarizeDailyIntake(record), [record]);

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

  function addFoodToMeal(mealId: string, food: CatalogFoodItem, grams: number) {
    const nextItem = createMealFoodItem(food, grams);
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: prev.meals.map((meal) =>
        meal.id === mealId ? { ...meal, items: [...meal.items, nextItem] } : meal,
      ),
    }));
  }

  function replaceFoodInMeal(mealId: string, itemId: string, food: CatalogFoodItem, grams: number) {
    setUndoMeals(record.meals.map((m) => ({ ...m, items: m.items.map((i) => ({ ...i })) })));
    const nextItem = createMealFoodItem(food, grams);
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: prev.meals.map((meal) =>
        meal.id === mealId
          ? { ...meal, items: meal.items.map((item) => (item.id === itemId ? nextItem : item)) }
          : meal,
      ),
    }));
    setExpandedItemId(null);
    setActionHint(`已替换为「${food.name} (${grams}g)」。`);
  }

  function updateItemFields(mealId: string, itemId: string, patch: Partial<MealFoodItem>) {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: prev.meals.map((meal) =>
        meal.id === mealId
          ? {
              ...meal,
              items: meal.items.map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
            }
          : meal,
      ),
    }));
  }

  function updateFoodGrams(mealId: string, itemId: string, grams: number) {
    const safeGrams = Number.isFinite(grams) && grams >= 0 ? Math.round(grams * 10) / 10 : 0;
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: prev.meals.map((meal) =>
        meal.id === mealId
          ? {
              ...meal,
              items: meal.items.map((item) => (item.id === itemId ? { ...item, grams: safeGrams } : item)),
            }
          : meal,
      ),
    }));
  }

  function toggleFoodLock(mealId: string, itemId: string) {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: prev.meals.map((meal) =>
        meal.id === mealId
          ? {
              ...meal,
              items: meal.items.map((item) => (item.id === itemId ? { ...item, locked: !item.locked } : item)),
            }
          : meal,
      ),
    }));
  }

  function removeFoodFromMeal(mealId: string, itemId: string) {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: prev.meals.map((meal) =>
        meal.id === mealId ? { ...meal, items: meal.items.filter((item) => item.id !== itemId) } : meal,
      ),
    }));
  }

  function toggleMealModifier(mealId: string, field: "eatingOutMultiplier" | "hiddenOil15g") {
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: prev.meals.map((meal) =>
        meal.id === mealId ? { ...meal, [field]: !meal[field] } : meal,
      ),
    }));
  }

  function addMealSection() {
    const count = record.meals.length + 1;
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: [
        ...prev.meals,
        {
          id: `meal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: `加餐 ${count - 3}`,
          ratio: 0.1,
          eatingOutMultiplier: false,
          hiddenOil15g: false,
          items: [],
        },
      ],
    }));
  }

  function removeMealSection(mealId: string) {
    if (record.meals.length <= 1) return;
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: prev.meals.filter((meal) => meal.id !== mealId),
    }));
  }

  function clearTodayMeals() {
    setUndoMeals(record.meals.map((m) => ({ ...m, items: m.items.map((i) => ({ ...i })) })));
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: createDefaultMealSections(),
    }));
    setActionHint("已清空当日分餐，可点击「撤销」恢复。");
  }

  function runSolveMealGrams() {
    const totalItems = record.meals.reduce((acc, m) => acc + m.items.length, 0);
    if (totalItems === 0) {
      setActionHint("请先在各餐次中添加今天想吃的食物，再点击自动计算克重。");
      return;
    }
    setUndoMeals(record.meals.map((m) => ({ ...m, items: m.items.map((i) => ({ ...i })) })));
    const solved = solveMealGrams(record.meals, dayTarget, record.customItems);
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: solved.meals,
    }));

    const sign = (n: number) => (n >= 0 ? `+${n}` : String(n));
    setActionHint(
      solved.solvedCount === 0
        ? "所有食物均已锁定，未改动克重；如需自动配算请先解锁部分食物。"
        : `已自动计算 ${solved.solvedCount} 项未锁定食物（保留 ${solved.lockedCount} 项锁定）：与目标偏差 ${sign(solved.delta.kcal)} kcal · P ${sign(solved.delta.proteinG)}g · C ${sign(solved.delta.carbsG)}g · F ${sign(solved.delta.fatG)}g`,
    );
  }

  function handleUndoMeals() {
    if (!undoMeals) return;
    const snapshot = undoMeals;
    setUndoMeals(null);
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: snapshot,
    }));
    setActionHint("已恢复到计算前的餐食克重。");
  }

  const recordedHistory = useMemo(() => {
    return Object.values(engineState.dailyRecords)
      .filter((rec) => rec.meals.some((m) => m.items.length > 0) || rec.customItems.length > 0)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((rec) => {
        const cycle = resolveCycleDayType(profile.cycle, rec.date);
        const resolvedType: DayType = rec.dayTypeOverride ?? cycle.dayType;
        const itemCount =
          rec.meals.reduce((sum, section) => sum + section.items.length, 0) + rec.customItems.length;
        return {
          date: rec.date,
          dayType: resolvedType,
          itemCount,
          intake: summarizeDailyIntake(rec),
        };
      });
  }, [engineState.dailyRecords, profile.cycle]);

  const copyableOtherDaysCount = useMemo(
    () => recordedHistory.filter((entry) => entry.date !== selectedDate).length,
    [recordedHistory, selectedDate],
  );

  function copyMealsFromDate(sourceDate: string) {
    const sourceRecord = engineState.dailyRecords[sourceDate];
    if (
      !sourceRecord ||
      (!sourceRecord.meals.some((m) => m.items.length > 0) && sourceRecord.customItems.length === 0)
    ) {
      return;
    }
    setUndoMeals(record.meals.map((m) => ({ ...m, items: m.items.map((i) => ({ ...i })) })));
    const clonedMeals: DailyMealSection[] = sourceRecord.meals.map((section) => ({
      ...section,
      items: section.items.map((item) => ({
        ...item,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      })),
    }));
    const clonedCustom = sourceRecord.customItems.map((item) => ({
      ...item,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    }));
    void upsertDailyRecord(selectedDate, (prev) => ({
      ...prev,
      meals: clonedMeals,
      customItems: clonedCustom.length > 0 ? clonedCustom : prev.customItems,
    }));
    setActionHint(`已复制 ${sourceDate} 的食物搭配到当前日期。`);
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

  const activePickerMeal = useMemo(
    () => (pickerTarget ? record.meals.find((m) => m.id === pickerTarget.mealId) ?? null : null),
    [pickerTarget, record.meals],
  );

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

            <button
              type="button"
              onClick={() => setCalendarModalMode("select")}
              className="btn-secondary text-xs tabular-nums"
              title="打开日历并标明有饮食/体重记录的日期"
            >
              <CalendarDays size={14} className="text-carbs" />
              <span>日历选日期</span>
            </button>

            <button
              type="button"
              onClick={() => setHistoryDrawerOpen(true)}
              className="btn-secondary text-xs tabular-nums"
            >
              <History size={14} className="text-carbs" />
              <span>历史记录 ({recordedHistory.length}天)</span>
            </button>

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

      {/* 5. Free-Form Daily Meal Builder & Gram Calculator */}
      <section className="lg:col-span-12 space-y-3">
        <div className="bento-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-ink">今日自由配餐与克重计算</h2>
            <p className="text-xs text-muted">
              完全由你从食物库自选食材并输入克重（当前 {intake.filledMealCount}/{record.meals.length} 餐 · 共 {intake.itemCount} 项），实时核算宏量与预算
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-xl border border-line bg-panel p-0.5 text-[11px]"
              role="group"
              aria-label="全局生熟重显示口径"
            >
              {(
                [
                  { id: "native", label: "默认口径" },
                  { id: "raw", label: "全部生重" },
                  { id: "cooked", label: "全部熟重" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setGlobalWeightDisplay(opt.id);
                    setItemWeightDisplay({});
                  }}
                  className={`rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                    globalWeightDisplay === opt.id ? "bg-ink text-surface" : "text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={runSolveMealGrams}
              className="btn-primary h-9 min-h-9 px-3 text-xs"
            >
              <Wand2 size={14} />
              <span>自动计算克重</span>
            </button>

            {undoMeals && (
              <button
                type="button"
                onClick={handleUndoMeals}
                className="btn-secondary h-9 min-h-9 px-3 text-xs"
              >
                <Undo2 size={14} />
                <span>撤销</span>
              </button>
            )}

            {copyableOtherDaysCount > 0 && (
              <button
                type="button"
                onClick={() => setCalendarModalMode("copy")}
                className="btn-secondary h-9 min-h-9 px-3 text-xs"
                title="从日历选择任意有记录日期复制餐食"
              >
                <Copy size={14} />
                <span>复制其他日期</span>
              </button>
            )}

            <button
              type="button"
              onClick={addMealSection}
              className="btn-secondary h-9 min-h-9 px-3 text-xs"
            >
              <Plus size={14} />
              <span>新增餐次</span>
            </button>

            {record.meals.some((m) => m.items.length > 0) && (
              <button
                type="button"
                onClick={clearTodayMeals}
                className="btn-secondary h-9 min-h-9 px-2.5 text-xs text-muted hover:text-guardrail"
              >
                清空
              </button>
            )}
          </div>
        </div>

        {actionHint && (
          <div className="rounded-xl border border-carbs/35 bg-carbs/10 px-3.5 py-2 text-xs font-medium text-ink">
            {actionHint}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {record.meals.map((meal) => {
            const mealTotals = calculateMealSectionMacros(meal);
            return (
              <article key={meal.id} className="bento-card flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-ink">{meal.name}</h3>
                      <span className="rounded-md bg-panel px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted">
                        {meal.items.length} 项
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                      <span className="font-bold text-ink">{mealTotals.kcal} kcal</span>
                      <span className="text-protein">P {mealTotals.proteinG}g</span>
                      <span className="text-carbs">C {mealTotals.carbsG}g</span>
                      <span className="text-fat">F {mealTotals.fatG}g</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPickerTarget({ mode: "add", mealId: meal.id })}
                      className="inline-flex h-8 items-center gap-1 rounded-xl bg-ink px-2.5 text-xs font-semibold text-surface hover:opacity-90"
                    >
                      <Plus size={13} />
                      <span>添加食物</span>
                    </button>
                    {record.meals.length > 1 && (
                      <button
                        type="button"
                        aria-label={`删除餐次 ${meal.name}`}
                        onClick={() => removeMealSection(meal.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-line bg-panel/60 text-muted hover:text-guardrail"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {meal.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-line bg-panel/30 px-4 py-6 text-center text-xs text-muted">
                    暂无食物，点击右上角「+ 添加食物」从你的食物库挑选并称重
                  </div>
                ) : (
                  <div className="divide-y divide-line rounded-xl border border-line bg-panel/35">
                    {meal.items.map((item) => {
                      const itemMacros = calculateItemMacros(item);
                      const catalogMatch = foodLookupById.get(item.foodId);
                      const toggleable = canToggleRawCooked(item, catalogMatch?.cookedRawRatio);
                      const ratioInfo = resolveCookedRawRatio(item, catalogMatch?.cookedRawRatio);
                      const nativeDisplayBasis: WeightDisplayBasis =
                        item.weightBasis === "cooked" ? "cooked" : "raw";
                      const activeDisplay: WeightDisplayBasis =
                        itemWeightDisplay[item.id] ??
                        (globalWeightDisplay === "native" || !toggleable
                          ? nativeDisplayBasis
                          : globalWeightDisplay);

                      const basisLabel =
                        WEIGHT_BASIS_LABELS[item.weightBasis as FoodWeightBasis] ?? item.weightBasis;
                      const displayBasisText =
                        activeDisplay === "cooked"
                          ? "熟重"
                          : item.weightBasis === "ready_to_eat"
                            ? "开袋即食"
                            : "生重";

                      const displayGrams = toDisplayWeightGrams(
                        item.grams,
                        item.weightBasis,
                        activeDisplay,
                        ratioInfo.ratio,
                      );
                      const displayMin =
                        item.minGrams != null
                          ? toDisplayWeightGrams(item.minGrams, item.weightBasis, activeDisplay, ratioInfo.ratio)
                          : null;
                      const displayMax =
                        item.maxGrams != null
                          ? toDisplayWeightGrams(item.maxGrams, item.weightBasis, activeDisplay, ratioInfo.ratio)
                          : null;

                      const boundsLabel =
                        displayMin == null && displayMax == null
                          ? "范围：不限"
                          : displayMin != null && displayMax != null
                            ? `${displayMin}~${displayMax}g`
                            : displayMin != null
                              ? `≥ ${displayMin}g`
                              : `≤ ${displayMax}g`;
                      const hasBounds = item.minGrams != null || item.maxGrams != null;
                      const isExpanded = expandedItemId === item.id;
                      const isConvertedView = toggleable && activeDisplay !== (item.weightBasis === "cooked" ? "cooked" : "raw");
                      const stepDelta =
                        item.category === "坚果" || item.category === "食物配料" || item.category === "补剂"
                          ? 5
                          : 10;

                      return (
                        <div key={item.id} className="space-y-2 px-3 py-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPickerTarget({
                                      mode: "replace",
                                      mealId: meal.id,
                                      itemId: item.id,
                                      currentItem: item,
                                    })
                                  }
                                  aria-label={`替换 ${item.name}`}
                                  title="点击替换为其他食物"
                                  className="group inline-flex min-w-0 items-center gap-1 text-left text-sm font-semibold text-ink hover:text-carbs"
                                >
                                  <span className="truncate underline-offset-2 group-hover:underline">
                                    {item.name}
                                  </span>
                                  <ArrowLeftRight
                                    size={11}
                                    className="shrink-0 text-muted opacity-65 transition-opacity group-hover:text-carbs group-hover:opacity-100"
                                  />
                                </button>

                                {toggleable ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setItemWeightDisplay((prev) => ({
                                        ...prev,
                                        [item.id]: activeDisplay === "raw" ? "cooked" : "raw",
                                      }))
                                    }
                                    aria-label={`切换 ${item.name} 生熟重显示`}
                                    title={`当前显示${displayBasisText}（熟生比 ${ratioInfo.ratio}）；点击切换生重/熟重`}
                                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                                      isConvertedView
                                        ? "border-carbs bg-carbs/15 text-carbs"
                                        : "border-line bg-surface text-carbs hover:border-carbs"
                                    }`}
                                  >
                                    <span>{displayBasisText}</span>
                                    <span className="opacity-70">⇄</span>
                                  </button>
                                ) : (
                                  <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-medium text-carbs border border-line">
                                    {basisLabel}
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setExpandedItemId((cur) => (cur === item.id ? null : item.id))}
                                  aria-expanded={isExpanded}
                                  aria-label={`设置 ${item.name} 上下限与熟生比`}
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium tabular-nums transition-colors ${
                                    hasBounds || isExpanded
                                      ? "border-calibration bg-calibration/15 text-calibration"
                                      : "border-line bg-surface text-muted hover:text-ink"
                                  }`}
                                >
                                  <SlidersHorizontal size={10} />
                                  <span>{boundsLabel}</span>
                                </button>
                              </div>
                              <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                                <strong className="text-ink">{itemMacros.kcal} kcal</strong> · P {itemMacros.proteinG}g · C{" "}
                                {itemMacros.carbsG}g · F {itemMacros.fatG}g
                                {isConvertedView && (
                                  <span className="ml-2 text-carbs">
                                    （{displayBasisText} {displayGrams}g ≈ {basisLabel}{" "}
                                    {Math.round(item.grams * 10) / 10}g · 熟生比 {ratioInfo.ratio}）
                                  </span>
                                )}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleFoodLock(meal.id, item.id)}
                                aria-pressed={item.locked}
                                aria-label={item.locked ? `解锁 ${item.name}` : `锁定 ${item.name}`}
                                title={item.locked ? "已锁定克重（自动计算时不改）" : "未锁定（自动计算时可调克重）"}
                                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${
                                  item.locked
                                    ? "border-protein bg-protein/15 text-protein"
                                    : "border-line bg-surface text-muted hover:text-ink"
                                }`}
                              >
                                {item.locked ? <Lock size={12} /> : <LockOpen size={12} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeFoodFromMeal(meal.id, item.id)}
                                aria-label={`移除 ${item.name}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-guardrail"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-muted">
                              每 100g（{basisLabel}）：{item.kcalPer100g} kcal · P {item.proteinPer100g}
                            </span>
                            <div className="inline-flex items-center rounded-lg border border-line bg-surface p-0.5">
                              <button
                                type="button"
                                aria-label={`减少 ${item.name} 克数`}
                                onClick={() => {
                                  const nextDisplay = Math.max(0, Math.round((displayGrams - stepDelta) * 10) / 10);
                                  updateFoodGrams(
                                    meal.id,
                                    item.id,
                                    fromDisplayWeightGrams(nextDisplay, item.weightBasis, activeDisplay, ratioInfo.ratio),
                                  );
                                }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-panel hover:text-ink"
                              >
                                <Minus size={12} />
                              </button>
                              <input
                                type="number"
                                min="0"
                                step="1"
                                aria-label={`${item.name} 克重`}
                                value={displayGrams}
                                onChange={(e) => {
                                  const nextDisplay = Number(e.target.value);
                                  updateFoodGrams(
                                    meal.id,
                                    item.id,
                                    fromDisplayWeightGrams(nextDisplay, item.weightBasis, activeDisplay, ratioInfo.ratio),
                                  );
                                }}
                                className="w-14 bg-transparent text-center text-xs font-bold tabular-nums text-ink focus:outline-none"
                              />
                              <span className="pr-1 text-[11px] text-muted">g</span>
                              <button
                                type="button"
                                aria-label={`增加 ${item.name} 克数`}
                                onClick={() => {
                                  const nextDisplay = Math.round((displayGrams + stepDelta) * 10) / 10;
                                  updateFoodGrams(
                                    meal.id,
                                    item.id,
                                    fromDisplayWeightGrams(nextDisplay, item.weightBasis, activeDisplay, ratioInfo.ratio),
                                  );
                                }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-panel hover:text-ink"
                              >
                                <Plus size={12} />
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="rounded-xl border border-line bg-surface/90 p-2.5 space-y-2 text-[11px]">
                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                <label className="block">
                                  <span className="mb-1 block text-muted">最小克重 ({displayBasisText})</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    placeholder="不限"
                                    aria-label={`${item.name} 最小克重`}
                                    value={displayMin ?? ""}
                                    onChange={(e) => {
                                      const raw = e.target.value.trim();
                                      if (raw === "") {
                                        updateItemFields(meal.id, item.id, { minGrams: null });
                                        return;
                                      }
                                      const parsed = Number(raw);
                                      if (Number.isFinite(parsed) && parsed >= 0) {
                                        updateItemFields(meal.id, item.id, {
                                          minGrams: fromDisplayWeightGrams(
                                            parsed,
                                            item.weightBasis,
                                            activeDisplay,
                                            ratioInfo.ratio,
                                          ),
                                        });
                                      }
                                    }}
                                    className="field h-8 px-2 text-xs tabular-nums"
                                  />
                                </label>

                                <label className="block">
                                  <span className="mb-1 block text-muted">最大克重 ({displayBasisText})</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    placeholder="不限"
                                    aria-label={`${item.name} 最大克重`}
                                    value={displayMax ?? ""}
                                    onChange={(e) => {
                                      const raw = e.target.value.trim();
                                      if (raw === "") {
                                        updateItemFields(meal.id, item.id, { maxGrams: null });
                                        return;
                                      }
                                      const parsed = Number(raw);
                                      if (Number.isFinite(parsed) && parsed >= 0) {
                                        updateItemFields(meal.id, item.id, {
                                          maxGrams: fromDisplayWeightGrams(
                                            parsed,
                                            item.weightBasis,
                                            activeDisplay,
                                            ratioInfo.ratio,
                                          ),
                                        });
                                      }
                                    }}
                                    className="field h-8 px-2 text-xs tabular-nums"
                                  />
                                </label>

                                {toggleable && (
                                  <label className="block">
                                    <span className="mb-1 block text-muted">
                                      熟生比 ({ratioInfo.source === "custom" ? "自定义" : ratioInfo.source === "catalog" ? "库内" : "估算"})
                                    </span>
                                    <input
                                      type="number"
                                      min="0.1"
                                      max="10"
                                      step="0.05"
                                      aria-label={`${item.name} 熟生比`}
                                      value={item.cookedRawRatio ?? ratioInfo.ratio}
                                      onChange={(e) => {
                                        const raw = e.target.value.trim();
                                        if (raw === "") {
                                          updateItemFields(meal.id, item.id, { cookedRawRatio: null });
                                          return;
                                        }
                                        const parsed = Number(raw);
                                        if (Number.isFinite(parsed) && parsed > 0 && parsed <= 20) {
                                          updateItemFields(meal.id, item.id, { cookedRawRatio: parsed });
                                        }
                                      }}
                                      className="field h-8 px-2 text-xs tabular-nums"
                                    />
                                  </label>
                                )}

                                <div className="flex items-end">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateItemFields(meal.id, item.id, { minGrams: null, maxGrams: null })
                                    }
                                    className="btn-secondary h-8 min-h-8 w-full px-2 text-[11px]"
                                  >
                                    恢复不限
                                  </button>
                                </div>
                              </div>

                              {item.minGrams != null &&
                                item.maxGrams != null &&
                                item.minGrams > item.maxGrams && (
                                  <p className="font-medium text-guardrail">
                                    最小克重不能大于最大克重（自动计算时将以下限为准）
                                  </p>
                                )}
                              {((item.minGrams != null && item.grams < item.minGrams) ||
                                (item.maxGrams != null && item.grams > item.maxGrams)) && (
                                <p className="text-calibration">
                                  当前克重在设定范围之外，点击「自动计算克重」将约束在设定范围内。
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-line pt-2.5">
                  <button
                    type="button"
                    onClick={() => toggleMealModifier(meal.id, "eatingOutMultiplier")}
                    aria-pressed={meal.eatingOutMultiplier}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                      meal.eatingOutMultiplier
                        ? "border-protein bg-protein/15 text-protein"
                        : "border-line bg-panel/70 text-muted hover:text-ink"
                    }`}
                  >
                    外食 ×1.18
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleMealModifier(meal.id, "hiddenOil15g")}
                    aria-pressed={meal.hiddenOil15g}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                      meal.hiddenOil15g
                        ? "border-calibration bg-calibration/15 text-calibration"
                        : "border-line bg-panel/70 text-muted hover:text-ink"
                    }`}
                  >
                    +15g 隐形油
                  </button>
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
              <h3 className="text-sm font-bold text-ink">临时加餐 / 免入库自由补录</h3>
            </div>
            <span className="text-xs text-muted">偶发外食或饮品可直接填名称和热量，不污染食物库</span>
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
      {historyDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-black/50 backdrop-blur-xs sm:items-stretch"
          role="dialog"
          aria-modal="true"
          aria-label="历史饮食记录"
        >
          <div className="flex h-[90dvh] w-full flex-col rounded-t-2xl border-t border-line bg-surface shadow-2xl sm:h-full sm:w-[480px] sm:rounded-none sm:rounded-l-2xl sm:border-l sm:border-t-0">
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted">Diet Log History</p>
                <h2 className="mt-0.5 text-lg font-bold text-ink">历史饮食记录</h2>
                <p className="mt-0.5 text-xs text-muted tabular-nums">
                  共 {recordedHistory.length} 天已记录 · 点击任意日期立即跳转查看与编辑
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                aria-label="关闭历史饮食记录"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-panel text-ink hover:bg-raised"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {recordedHistory.length === 0 ? (
                <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-line text-xs text-muted">
                  暂无历史饮食记录
                </div>
              ) : (
                recordedHistory.map((entry) => {
                  const isActive = entry.date === selectedDate;
                  return (
                    <button
                      key={entry.date}
                      type="button"
                      onClick={() => {
                        setSelectedDate(entry.date);
                        setHistoryDrawerOpen(false);
                      }}
                      className={`w-full rounded-xl border p-3 text-left transition-colors ${
                        isActive
                          ? "border-ink bg-panel shadow-sm"
                          : "border-line bg-panel/40 hover:bg-panel/80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold tabular-nums text-ink">{entry.date}</span>
                          {entry.date === today && (
                            <span className="rounded bg-ink px-1.5 py-0.5 text-[10px] font-bold text-surface">
                              今天
                            </span>
                          )}
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              entry.dayType === "training"
                                ? "bg-protein/15 text-protein"
                                : "bg-fat/15 text-fat"
                            }`}
                          >
                            {entry.dayType === "training" ? "训练日" : "休息日"}
                          </span>
                        </div>
                        <span className="text-sm font-extrabold tabular-nums text-ink">
                          {entry.intake.kcal} kcal
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs tabular-nums text-muted">
                        <span>{entry.itemCount} 项食物</span>
                        <span>
                          P {entry.intake.proteinG}g · C {entry.intake.carbsG}g · F {entry.intake.fatG}g
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      <FoodPickerModal
        open={activePickerMeal != null && pickerTarget != null}
        mealName={activePickerMeal?.name ?? "餐次"}
        replaceItem={
          pickerTarget?.mode === "replace"
            ? { name: pickerTarget.currentItem.name, grams: pickerTarget.currentItem.grams }
            : null
        }
        onClose={() => setPickerTarget(null)}
        onAddFood={(food, grams) => {
          if (!activePickerMeal || !pickerTarget) return;
          if (pickerTarget.mode === "replace") {
            replaceFoodInMeal(activePickerMeal.id, pickerTarget.itemId, food, grams);
          } else {
            addFoodToMeal(activePickerMeal.id, food, grams);
          }
        }}
      />
      <DateRecordPickerModal
        open={calendarModalMode != null}
        mode={calendarModalMode ?? "select"}
        today={today}
        selectedDate={selectedDate}
        weekStartsOn={preferences.weekStartsOn}
        dailyRecords={engineState.dailyRecords}
        bodyLogDates={bodyLogDates}
        onClose={() => setCalendarModalMode(null)}
        onConfirmDate={(date) => {
          if (calendarModalMode === "copy") {
            copyMealsFromDate(date);
          } else {
            setSelectedDate(date);
          }
        }}
      />
    </div>
  );
}
