"use client";

import { ArrowLeftRight, Check, Plus, Search, UtensilsCrossed, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/app/AppProvider";
import {
  FOOD_CATEGORIES,
  WEIGHT_BASIS_LABELS,
  type CatalogFoodItem,
  type FoodWeightBasis,
} from "@/domain/globalFoods";
import { getDefaultGramsForCategory } from "@/domain/meals";

interface FoodPickerModalProps {
  open: boolean;
  mealName: string;
  replaceItem?: { name: string; grams: number } | null;
  onClose: () => void;
  onAddFood: (food: CatalogFoodItem, grams: number) => void;
}

export function FoodPickerModal({
  open,
  mealName,
  replaceItem = null,
  onClose,
  onAddFood,
}: FoodPickerModalProps) {
  const { foodOverrides, globalFoods, userFoods } = useApp();
  const personalFoods = useMemo(() => [...foodOverrides, ...userFoods], [foodOverrides, userFoods]);
  const isReplaceMode = replaceItem != null;

  const [sourceTab, setSourceTab] = useState<"personal" | "global">(
    personalFoods.length > 0 ? "personal" : "global",
  );
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("全部");
  const [gramsById, setGramsById] = useState<Record<string, string>>({});
  const [addedHint, setAddedHint] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSearch("");
    setCategoryFilter("全部");
    setGramsById({});
    setAddedHint(null);
  }, [open, replaceItem?.name]);

  const filteredFoods = useMemo(() => {
    const base = sourceTab === "personal" ? personalFoods : globalFoods;
    const kw = search.trim().toLowerCase();
    return base.filter((item) => {
      if (categoryFilter !== "全部" && item.category !== categoryFilter) return false;
      if (!kw) return true;
      const inName = item.name.toLowerCase().includes(kw);
      const inAlias = item.aliases?.some((a) => a.toLowerCase().includes(kw)) ?? false;
      return inName || inAlias;
    });
  }, [categoryFilter, globalFoods, personalFoods, search, sourceTab]);

  if (!open) return null;

  function handlePick(food: CatalogFoodItem) {
    const fallbackGrams =
      isReplaceMode && replaceItem && replaceItem.grams > 0
        ? replaceItem.grams
        : getDefaultGramsForCategory(food.category);
    const rawStr = gramsById[food.id];
    const parsed = rawStr != null ? Number(rawStr) : fallbackGrams;
    const grams = Number.isFinite(parsed) && parsed >= 0 ? parsed : fallbackGrams;
    onAddFood(food, grams);
    if (isReplaceMode) {
      onClose();
      return;
    }
    setAddedHint(`已加入「${mealName}」：${food.name} (${grams}g)`);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isReplaceMode ? `替换${replaceItem?.name ?? "食物"}` : `添加食物到${mealName}`}
    >
      <div className="flex h-[88dvh] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-2xl sm:h-[640px] sm:max-w-[680px] sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
              {isReplaceMode ? "Replace Food" : "Add Food"}
            </p>
            <h2 className="text-base font-bold text-ink">
              {isReplaceMode ? `替换「${mealName}」中的「${replaceItem?.name}」` : `添加食物到「${mealName}」`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/foods" onClick={onClose} className="btn-secondary h-8 min-h-8 px-2.5 text-xs">
              新增国标食物
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭食物选择器"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-panel text-ink hover:bg-raised"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="space-y-2.5 border-b border-line bg-panel/40 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-line bg-surface p-0.5">
              <button
                type="button"
                onClick={() => setSourceTab("personal")}
                className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                  sourceTab === "personal" ? "bg-ink text-surface" : "text-muted hover:text-ink"
                }`}
              >
                个人食物库 ({personalFoods.length})
              </button>
              <button
                type="button"
                onClick={() => setSourceTab("global")}
                className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                  sourceTab === "global" ? "bg-ink text-surface" : "text-muted hover:text-ink"
                }`}
              >
                中国生重基准库 ({globalFoods.length})
              </button>
            </div>

            <div className="relative flex-1 sm:max-w-[240px]">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                placeholder="搜索食物名称…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="field h-9 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            {["全部", ...FOOD_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  categoryFilter === cat
                    ? "bg-ink text-surface"
                    : "border border-line bg-surface text-muted hover:text-ink"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {addedHint && (
            <div className="flex items-center gap-1.5 rounded-xl border border-fat/40 bg-fat/10 px-3 py-1.5 text-xs font-medium text-ink">
              <Check size={13} className="text-fat" />
              <span>{addedHint}</span>
            </div>
          )}
        </div>

        {/* Food List */}
        <div className="flex-1 divide-y divide-line overflow-y-auto px-5">
          {filteredFoods.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted">
              <UtensilsCrossed size={24} className="mx-auto mb-2 text-muted-soft" />
              没有匹配的食材，可切换上方库标签或前往「食物库」录入。
            </div>
          ) : (
            filteredFoods.map((food) => {
              const basisLabel =
                WEIGHT_BASIS_LABELS[(food.weightBasis ?? "none") as FoodWeightBasis] ?? String(food.weightBasis);
              const defaultDisplayGrams =
                isReplaceMode && replaceItem && replaceItem.grams > 0
                  ? replaceItem.grams
                  : getDefaultGramsForCategory(food.category);
              const gramsValue = gramsById[food.id] ?? String(defaultDisplayGrams);

              return (
                <div key={food.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-ink">{food.name}</span>
                      <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] text-muted">{food.category}</span>
                      <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] font-medium text-carbs">
                        {basisLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                      每 100g：<strong className="text-ink">{food.kcalPer100g} kcal</strong> · P {food.proteinPer100g}g · C{" "}
                      {food.carbsPer100g}g · F {food.fatPer100g}g
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      aria-label={`${food.name} 克数`}
                      value={gramsValue}
                      onChange={(e) =>
                        setGramsById((prev) => ({
                          ...prev,
                          [food.id]: e.target.value,
                        }))
                      }
                      className="h-8 w-16 rounded-lg border border-line bg-surface px-2 text-center text-xs font-bold tabular-nums text-ink focus:border-carbs focus:outline-none"
                    />
                    <span className="text-xs text-muted">g</span>
                    <button
                      type="button"
                      onClick={() => handlePick(food)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-ink px-2.5 text-xs font-semibold text-surface hover:opacity-90"
                    >
                      {isReplaceMode ? <ArrowLeftRight size={12} /> : <Plus size={12} />}
                      <span>{isReplaceMode ? "替换" : "添加"}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-line bg-panel/30 px-5 py-3">
          <span className="text-xs text-muted">添加后可直接在餐次卡片调整克重或锁定并自动计算</span>
          <button type="button" onClick={onClose} className="btn-primary h-9 min-h-9 px-4 text-xs">
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
