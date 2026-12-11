"use client";

import { Scale } from "lucide-react";
import { useState } from "react";
import { MEAL_PREP_PRESETS, calculateMealPrepSplit } from "@/domain/mealPrep";

export function MealPrepCalculator({ compact = false }: { compact?: boolean }) {
  const [rawWeightG, setRawWeightG] = useState("400");
  const [cookedWeightG, setCookedWeightG] = useState("920");
  const [portions, setPortions] = useState("4");

  const result = calculateMealPrepSplit({
    rawWeightG: Number(rawWeightG),
    cookedWeightG: Number(cookedWeightG),
    portions: Number(portions),
  });

  return (
    <div className={compact ? "space-y-4" : "bento-card space-y-4"}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-panel text-carbs">
            <Scale size={16} />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">自炊生重转熟重均分器</h2>
            <p className="text-xs text-muted">输入生重、熟重与分装盒数，即时换算每盒克数</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {MEAL_PREP_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              setRawWeightG(String(preset.rawWeightG));
              setCookedWeightG(String(preset.cookedWeightG));
              setPortions(String(preset.portions));
            }}
            className="rounded-lg border border-line bg-panel/70 px-2.5 py-1 text-xs font-medium text-ink hover:border-carbs"
          >
            {preset.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <label className="block">
          <span className="metric-label mb-1 block">总生重 (g)</span>
          <input
            type="number"
            min="1"
            step="1"
            value={rawWeightG}
            onChange={(e) => setRawWeightG(e.target.value)}
            className="field tabular-nums"
          />
        </label>
        <label className="block">
          <span className="metric-label mb-1 block">总熟重 (g)</span>
          <input
            type="number"
            min="1"
            step="1"
            value={cookedWeightG}
            onChange={(e) => setCookedWeightG(e.target.value)}
            className="field tabular-nums"
          />
        </label>
        <label className="block">
          <span className="metric-label mb-1 block">分装份数</span>
          <input
            type="number"
            min="1"
            step="1"
            value={portions}
            onChange={(e) => setPortions(e.target.value)}
            className="field tabular-nums"
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <div className="bento-subpanel">
          <p className="text-[11px] text-muted">每盒应装熟重</p>
          <p className="mt-1 tabular-nums text-xl font-bold text-carbs">
            {result.valid ? `${result.perPortionCookedG} g` : "—"}
          </p>
        </div>
        <div className="bento-subpanel">
          <p className="text-[11px] text-muted">每盒折合生重</p>
          <p className="mt-1 tabular-nums text-xl font-bold text-ink">
            {result.valid ? `${result.perPortionRawG} g` : "—"}
          </p>
        </div>
        <div className="bento-subpanel">
          <p className="text-[11px] text-muted">熟/生倍率</p>
          <p className="mt-1 tabular-nums text-xl font-bold text-ink">
            {result.valid ? `×${result.yieldRatio}` : "—"}
          </p>
        </div>
      </div>
    </div>
  );
}
