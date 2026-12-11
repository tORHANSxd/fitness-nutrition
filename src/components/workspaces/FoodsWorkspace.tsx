"use client";

import { Archive, CheckCircle2, Plus, Search, ShieldAlert, UtensilsCrossed } from "lucide-react";
import { useMemo, useState } from "react";
import { FoodAuditDrawer } from "@/components/FoodAuditDrawer";
import { GbFoodForm } from "@/components/GbFoodForm";
import { useApp } from "@/components/app/AppProvider";
import { getIssueLabel, type FoodAuditResult } from "@/domain/foodAuditEngine";
import {
  FOOD_CATEGORIES,
  WEIGHT_BASIS_LABELS,
  type CatalogFoodItem,
  type FoodWeightBasis,
} from "@/domain/globalFoods";
import { createMealFoodItem } from "@/domain/meals";

type CatalogTab = "personal" | "global";

export function FoodsWorkspace() {
  const {
    activeFoodIssueCount,
    addUserFood,
    archiveUserFood,
    foodAuditReport,
    foodOverrides,
    globalFoods,
    today,
    upsertDailyRecord,
    userFoods,
  } = useApp();

  const [auditOpen, setAuditOpen] = useState(false);
  const [tab, setTab] = useState<CatalogTab>(userFoods.length > 0 ? "personal" : "global");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("全部");
  const [quickLogGrams, setQuickLogGrams] = useState<Record<string, string>>({});
  const [targetMealId, setTargetMealId] = useState<string>("lunch");
  const [loggedHint, setLoggedHint] = useState<string | null>(null);

  const auditByFoodId = useMemo(
    () => new Map<string, FoodAuditResult>(foodAuditReport.results.map((r) => [r.foodId, r])),
    [foodAuditReport.results],
  );

  const personalFoods = useMemo(
    () => [...foodOverrides, ...userFoods],
    [foodOverrides, userFoods],
  );

  const activeList = useMemo(() => {
    const base: CatalogFoodItem[] = tab === "personal" ? personalFoods : globalFoods;
    const kw = search.trim().toLowerCase();
    return base.filter((item) => {
      if (categoryFilter !== "全部" && item.category !== categoryFilter) return false;
      if (!kw) return true;
      const inName = item.name.toLowerCase().includes(kw);
      const inAliases = item.aliases?.some((a) => a.toLowerCase().includes(kw)) ?? false;
      return inName || inAliases;
    });
  }, [categoryFilter, globalFoods, personalFoods, search, tab]);

  function quickLogToToday(food: CatalogFoodItem) {
    const grams = Number(quickLogGrams[food.id] ?? "100");
    if (!Number.isFinite(grams) || grams <= 0) return;
    const kcal = Math.round((food.kcalPer100g * grams) / 100);
    const mealItem = createMealFoodItem(food, grams);
    const mealLabel =
      targetMealId === "breakfast"
        ? "早餐"
        : targetMealId === "snack"
          ? "加餐"
          : targetMealId === "dinner"
            ? "晚餐"
            : "午餐";

    void upsertDailyRecord(today, (prev) => {
      const hasTarget = prev.meals.some((m) => m.id === targetMealId);
      const nextMeals = hasTarget
        ? prev.meals.map((m) => (m.id === targetMealId ? { ...m, items: [...m.items, mealItem] } : m))
        : prev.meals.map((m, idx) => (idx === 0 ? { ...m, items: [...m.items, mealItem] } : m));
      return { ...prev, meals: nextMeals };
    });

    setLoggedHint(`已将 ${food.name} ${grams}g（${kcal} kcal）加入今日「${mealLabel}」`);
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 1. Health Banner */}
      <section className="bento-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:col-span-12">
        <div className="flex items-start gap-3">
          <span
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              activeFoodIssueCount > 0 ? "bg-protein/15 text-protein" : "bg-fat/15 text-fat"
            }`}
          >
            {activeFoodIssueCount > 0 ? <ShieldAlert size={20} /> : <CheckCircle2 size={20} />}
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">
              {activeFoodIssueCount > 0
                ? `食物库体检发现 ${activeFoodIssueCount} 项待核对记录`
                : "中国买菜 + 生重标准食物库状态健康"}
            </h2>
            <p className="text-xs text-muted">
              内置 {globalFoods.length} 项中国菜场/商超净生重基准，个人库 {personalFoods.length} 项；支持千焦自动换算与安全合并
            </p>
          </div>
        </div>

        <button type="button" onClick={() => setAuditOpen(true)} className="btn-secondary shrink-0 text-xs">
          <span>打开食物库体检</span>
          {activeFoodIssueCount > 0 && (
            <span className="rounded-full bg-protein px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
              {activeFoodIssueCount}
            </span>
          )}
        </button>
      </section>

      {/* 2. GB 28050 Food Form */}
      <section className="lg:col-span-12">
        <GbFoodForm onSubmitFood={addUserFood} />
      </section>

      {/* 3. Catalog Browser */}
      <section className="bento-card space-y-4 lg:col-span-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-line bg-panel p-1">
            <button
              type="button"
              onClick={() => setTab("personal")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === "personal" ? "bg-ink text-surface" : "text-muted hover:text-ink"
              }`}
            >
              个人食物库 ({personalFoods.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("global")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                tab === "global" ? "bg-ink text-surface" : "text-muted hover:text-ink"
              }`}
            >
              中国菜场生重基准库 ({globalFoods.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                placeholder="搜索食物名称或别名…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="field w-48 pl-8 text-xs sm:w-60"
              />
            </div>

            <select
              aria-label="按分类筛选"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="field w-32 text-xs"
            >
              <option value="全部">全部分类</option>
              {FOOD_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="记入今日目标餐次"
              value={targetMealId}
              onChange={(e) => setTargetMealId(e.target.value)}
              className="field w-28 text-xs"
            >
              <option value="breakfast">加入早餐</option>
              <option value="lunch">加入午餐</option>
              <option value="snack">加入加餐</option>
              <option value="dinner">加入晚餐</option>
            </select>
          </div>
        </div>

        {loggedHint && (
          <div className="rounded-xl border border-fat/35 bg-fat/10 px-3 py-2 text-xs font-medium text-ink">
            {loggedHint}
          </div>
        )}

        {activeList.length === 0 ? (
          <div className="rounded-2xl border border-line bg-panel/40 p-8 text-center text-xs text-muted">
            <UtensilsCrossed size={24} className="mx-auto mb-2 text-muted-soft" />
            {tab === "personal" && personalFoods.length === 0
              ? "个人食物库暂无条目，可在上方用国标防呆录入器快速添加，或切换到「中国菜场生重基准库」记入今日摄入。"
              : "没有匹配的食材条目。"}
          </div>
        ) : (
          <div className="divide-y divide-line rounded-2xl border border-line bg-panel/30">
            {activeList.map((food) => {
              const audit = auditByFoodId.get(food.id);
              const basisLabel = WEIGHT_BASIS_LABELS[(food.weightBasis ?? "none") as FoodWeightBasis] ?? String(food.weightBasis);
              const gramsValue = quickLogGrams[food.id] ?? "100";

              return (
                <div
                  key={food.id}
                  className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm text-ink">{food.name}</span>
                      <span className="rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted border border-line">
                        {food.category}
                      </span>
                      <span className="rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-medium text-carbs border border-line">
                        {basisLabel}
                      </span>
                      {audit && audit.verdict !== "PASS" && (
                        <button
                          type="button"
                          onClick={() => setAuditOpen(true)}
                          className="rounded-md bg-protein/15 px-1.5 py-0.5 text-[10px] font-semibold text-protein hover:bg-protein/25"
                        >
                          {getIssueLabel(audit.issues[0].code)}
                        </button>
                      )}
                    </div>

                    <p className="text-xs tabular-nums text-muted">
                      每 100g：<strong className="text-ink">{food.kcalPer100g} kcal</strong> · P {food.proteinPer100g}g · C{" "}
                      {food.carbsPer100g}g · F {food.fatPer100g}g
                      {food.servingDescription ? ` — ${food.servingDescription}` : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      aria-label={`${food.name} 称重克数`}
                      value={gramsValue}
                      onChange={(e) =>
                        setQuickLogGrams((prev) => ({
                          ...prev,
                          [food.id]: e.target.value,
                        }))
                      }
                      className="h-8 w-16 rounded-lg border border-line bg-surface px-2 text-center text-xs font-semibold tabular-nums text-ink focus:border-carbs focus:outline-none"
                    />
                    <span className="text-xs text-muted">g</span>
                    <button
                      type="button"
                      onClick={() => quickLogToToday(food)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-panel"
                    >
                      <Plus size={12} />
                      <span>记入今日</span>
                    </button>
                    {food.source !== "public" && (
                      <button
                        type="button"
                        aria-label={`归档 ${food.name}`}
                        onClick={() => void archiveUserFood(food.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-xs text-muted hover:text-guardrail"
                      >
                        <Archive size={12} />
                        <span>归档</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <FoodAuditDrawer open={auditOpen} onClose={() => setAuditOpen(false)} />
    </div>
  );
}
