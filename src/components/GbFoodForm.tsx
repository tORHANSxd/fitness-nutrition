"use client";

import { AlertTriangle, CheckCircle2, Flame, Plus, ShieldCheck } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { evaluateFormMacros } from "@/domain/foodAuditEngine";
import { FOOD_CATEGORIES, type FoodCategory, type FoodWeightBasis } from "@/domain/globalFoods";
import type { CreateUserFoodInput } from "@/lib/foodStorage";

interface GbFoodFormProps {
  onSubmitFood: (input: CreateUserFoodInput) => Promise<unknown>;
}

const BASIS_OPTIONS: Array<{ value: FoodWeightBasis; label: string; hint: string }> = [
  { value: "raw", label: "生重净肉 (默认)", hint: "电子秤称量生鲜可食部" },
  { value: "cooked", label: "熟重", hint: "烹调熟制后成品称重" },
  { value: "ready_to_eat", label: "开袋即食", hint: "全麦面包/希腊酸奶/卤牛腱等" },
];

export function GbFoodForm({ onSubmitFood }: GbFoodFormProps) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<FoodCategory>("主食");
  const [portionMode, setPortionMode] = useState<"per_100g" | "per_serving">("per_100g");
  const [servingGrams, setServingGrams] = useState("100");
  const [energyUnit, setEnergyUnit] = useState<"kcal" | "kJ">("kcal");
  const [energyInput, setEnergyInput] = useState("");
  const [lastConvertedKj, setLastConvertedKj] = useState<number | null>(null);

  const [proteinInput, setProteinInput] = useState("");
  const [carbsInput, setCarbsInput] = useState("");
  const [fatInput, setFatInput] = useState("");
  const [fiberInput, setFiberInput] = useState("");
  const [weightBasis, setWeightBasis] = useState<FoodWeightBasis>("raw");

  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const scaleFactor = useMemo(() => {
    if (portionMode === "per_100g") return 1;
    const grams = Number(servingGrams);
    if (!Number.isFinite(grams) || grams <= 0) return 0;
    return 100 / grams;
  }, [portionMode, servingGrams]);

  const normalizedPer100g = useMemo(() => {
    const rawEnergy = Number(energyInput) || 0;
    const kcalRawInput = energyUnit === "kJ" ? rawEnergy / 4.184 : rawEnergy;
    const kcalPer100g = Math.round(kcalRawInput * scaleFactor * 10) / 10;
    const proteinPer100g = Math.round((Number(proteinInput) || 0) * scaleFactor * 100) / 100;
    const carbsPer100g = Math.round((Number(carbsInput) || 0) * scaleFactor * 100) / 100;
    const fatPer100g = Math.round((Number(fatInput) || 0) * scaleFactor * 100) / 100;
    const fiberVal = fiberInput.trim() === "" ? null : Math.round((Number(fiberInput) || 0) * scaleFactor * 100) / 100;
    return { kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g, fiberPer100g: fiberVal };
  }, [carbsInput, energyInput, energyUnit, fatInput, fiberInput, proteinInput, scaleFactor]);

  const evaluation = useMemo(
    () =>
      evaluateFormMacros({
        name,
        kcalPer100g: normalizedPer100g.kcalPer100g,
        proteinPer100g: normalizedPer100g.proteinPer100g,
        carbsPer100g: normalizedPer100g.carbsPer100g,
        fatPer100g: normalizedPer100g.fatPer100g,
        fiberPer100g: normalizedPer100g.fiberPer100g,
      }),
    [name, normalizedPer100g],
  );

  function handleEnergyBlur() {
    if (energyUnit !== "kJ") return;
    const rawKj = Number(energyInput);
    if (!Number.isFinite(rawKj) || rawKj <= 0) return;
    const convertedKcal = Math.round((rawKj / 4.184) * 10) / 10;
    setLastConvertedKj(rawKj);
    setEnergyUnit("kcal");
    setEnergyInput(String(convertedKcal));
  }

  function toggleEnergyUnit(targetUnit: "kcal" | "kJ") {
    if (targetUnit === energyUnit) return;
    const current = Number(energyInput);
    if (Number.isFinite(current) && current > 0) {
      if (targetUnit === "kcal") {
        setLastConvertedKj(current);
        setEnergyInput(String(Math.round((current / 4.184) * 10) / 10));
      } else {
        setEnergyInput(String(Math.round(current * 4.184)));
      }
    }
    setEnergyUnit(targetUnit);
  }

  function applySuggestedKjFix() {
    if (evaluation.suggestedKcalFromKj == null) return;
    const rawCurrent = Number(energyInput);
    if (Number.isFinite(rawCurrent) && rawCurrent > 0) {
      setLastConvertedKj(rawCurrent);
    }
    setEnergyUnit("kcal");
    if (portionMode === "per_serving" && scaleFactor > 0) {
      setEnergyInput(String(Math.round((evaluation.suggestedKcalFromKj / scaleFactor) * 10) / 10));
    } else {
      setEnergyInput(String(evaluation.suggestedKcalFromKj));
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setStatusMessage(null);
    if (!name.trim()) {
      setStatusMessage({ tone: "error", text: "请填写食物名称。" });
      return;
    }
    if (portionMode === "per_serving" && scaleFactor <= 0) {
      setStatusMessage({ tone: "error", text: "请填写有效的每份净重克数（> 0）。" });
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitFood({
        name: name.trim(),
        category,
        kcalPer100g: normalizedPer100g.kcalPer100g,
        proteinPer100g: normalizedPer100g.proteinPer100g,
        carbsPer100g: normalizedPer100g.carbsPer100g,
        fatPer100g: normalizedPer100g.fatPer100g,
        fiberPer100g: normalizedPer100g.fiberPer100g,
        weightBasis,
        servingDescription:
          lastConvertedKj != null
            ? `国标标签录入（原千焦 ${lastConvertedKj} kJ 已 ÷4.184 换算；${portionMode === "per_serving" ? `按每份 ${servingGrams}g 折算至 100g` : "按每 100g"}）。`
            : portionMode === "per_serving"
              ? `按每份 ${servingGrams}g 包装标示折算至每 100g。`
              : "按每 100g 国标口径录入。",
      });

      setName("");
      setEnergyInput("");
      setProteinInput("");
      setCarbsInput("");
      setFatInput("");
      setFiberInput("");
      setLastConvertedKj(null);
      setEnergyUnit("kcal");
      setPortionMode("per_100g");
      setServingGrams("100");
      setWeightBasis("raw");
      setStatusMessage({ tone: "ok", text: "已按每 100g 标准保存至个人食物库。" });
    } catch (err) {
      setStatusMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "保存失败，请检查登录状态或网络。",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="bento-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-panel text-carbs">
            <ShieldCheck size={17} />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">国标防呆录入器（GB 28050 + 生重基准）</h2>
            <p className="text-xs text-muted">直接照抄国内包装千焦或按份折算，自动校准 4P + 4C + 9F</p>
          </div>
        </div>
      </div>

      {/* Name + Category */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block sm:col-span-2">
          <span className="metric-label mb-1 block">食物名称</span>
          <input
            type="text"
            placeholder="例如：山姆脱脂希腊酸奶 / 盒马鲜切猪里脊"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="field"
          />
        </label>
        <label className="block">
          <span className="metric-label mb-1 block">分类</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as FoodCategory)}
            className="field"
          >
            {FOOD_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Portion Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel/60 p-2.5">
        <div className="inline-flex rounded-lg border border-line bg-surface p-0.5" role="group" aria-label="计量基准切换">
          <button
            type="button"
            onClick={() => setPortionMode("per_100g")}
            className={`rounded-md px-3 py-1 text-xs font-semibold ${
              portionMode === "per_100g" ? "bg-ink text-surface" : "text-muted hover:text-ink"
            }`}
          >
            每 100g 标示
          </button>
          <button
            type="button"
            onClick={() => setPortionMode("per_serving")}
            className={`rounded-md px-3 py-1 text-xs font-semibold ${
              portionMode === "per_serving" ? "bg-ink text-surface" : "text-muted hover:text-ink"
            }`}
          >
            按每份包装折算
          </button>
        </div>

        {portionMode === "per_serving" ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted">每份净重</span>
            <input
              type="number"
              min="1"
              step="0.1"
              aria-label="每份克数"
              value={servingGrams}
              onChange={(e) => setServingGrams(e.target.value)}
              className="h-8 w-20 rounded-lg border border-line bg-surface px-2 text-center font-bold tabular-nums text-ink focus:border-carbs focus:outline-none"
            />
            <span className="text-muted">g（自动折算为每 100g）</span>
          </div>
        ) : (
          <span className="text-xs text-muted">直接填写标签中“每 100g / 每 100mL”数值</span>
        )}
      </div>

      {/* Energy + Macros */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="col-span-2 sm:col-span-1">
          <div className="mb-1 flex items-center justify-between">
            <span className="metric-label">能量 ({energyUnit})</span>
            <div className="inline-flex rounded-md border border-line bg-panel p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => toggleEnergyUnit("kcal")}
                className={`rounded px-1.5 py-0.5 ${energyUnit === "kcal" ? "bg-ink text-surface" : "text-muted"}`}
              >
                kcal
              </button>
              <button
                type="button"
                onClick={() => toggleEnergyUnit("kJ")}
                className={`rounded px-1.5 py-0.5 ${energyUnit === "kJ" ? "bg-carbs text-white" : "text-muted"}`}
              >
                kJ
              </button>
            </div>
          </div>
          <input
            type="number"
            step="0.1"
            min="0"
            aria-label={`能量输入（${energyUnit}）`}
            placeholder={energyUnit === "kJ" ? "照抄千焦数字" : "大卡"}
            value={energyInput}
            onChange={(e) => setEnergyInput(e.target.value)}
            onBlur={handleEnergyBlur}
            className="field tabular-nums"
          />
          {energyUnit === "kJ" ? (
            <p className="mt-1 text-[10px] text-carbs">失焦自动按 ÷ 4.184 转为大卡</p>
          ) : (
            lastConvertedKj != null && (
              <p className="mt-1 text-[10px] text-muted tabular-nums">原 {lastConvertedKj} kJ 已转换</p>
            )
          )}
        </div>

        <label className="block">
          <span className="metric-label mb-1 block">蛋白质 (g)</span>
          <input
            type="number"
            step="0.1"
            min="0"
            placeholder="0"
            value={proteinInput}
            onChange={(e) => setProteinInput(e.target.value)}
            className="field tabular-nums"
          />
        </label>

        <label className="block">
          <span className="metric-label mb-1 block">碳水 (g)</span>
          <input
            type="number"
            step="0.1"
            min="0"
            placeholder="0"
            value={carbsInput}
            onChange={(e) => setCarbsInput(e.target.value)}
            className="field tabular-nums"
          />
        </label>

        <label className="block">
          <span className="metric-label mb-1 block">脂肪 (g)</span>
          <input
            type="number"
            step="0.1"
            min="0"
            placeholder="0"
            value={fatInput}
            onChange={(e) => setFatInput(e.target.value)}
            className="field tabular-nums"
          />
        </label>

        <label className="block">
          <span className="metric-label mb-1 block">纤维 (g 选填)</span>
          <input
            type="number"
            step="0.1"
            min="0"
            placeholder="可选"
            value={fiberInput}
            onChange={(e) => setFiberInput(e.target.value)}
            className="field tabular-nums"
          />
        </label>
      </div>

      {/* Converted Per-100g Preview when per_serving */}
      {portionMode === "per_serving" && (
        <div className="rounded-xl border border-line bg-panel/50 px-3 py-2 text-xs tabular-nums text-muted">
          折算为每 100g：<strong className="text-ink">{normalizedPer100g.kcalPer100g} kcal</strong> · P{" "}
          {normalizedPer100g.proteinPer100g}g · C {normalizedPer100g.carbsPer100g}g · F {normalizedPer100g.fatPer100g}g
        </div>
      )}

      {/* Weight Basis Mandatory Selector */}
      <div className="space-y-1.5">
        <span className="metric-label block">称重基准（必选）</span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="称重基准">
          {BASIS_OPTIONS.map((option) => {
            const active = weightBasis === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setWeightBasis(option.value)}
                className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                  active ? "border-ink bg-ink text-surface" : "border-line bg-panel/60 text-ink hover:bg-panel"
                }`}
              >
                <p className="text-xs font-bold">{option.label}</p>
                <p className={`mt-0.5 text-[11px] ${active ? "text-surface/80" : "text-muted"}`}>{option.hint}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Real-time Atwater Validation Bar */}
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
          evaluation.status === "warning"
            ? "border-protein/50 bg-protein/15 text-ink"
            : evaluation.status === "ok"
              ? "border-fat/40 bg-fat/10 text-ink"
              : "border-line bg-panel/50 text-muted"
        }`}
      >
        <div className="flex items-start gap-2">
          {evaluation.status === "warning" ? (
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-protein" />
          ) : evaluation.status === "ok" ? (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-fat" />
          ) : (
            <Flame size={15} className="mt-0.5 shrink-0 text-muted" />
          )}
          <span className="leading-relaxed">{evaluation.message}</span>
        </div>

        {evaluation.suggestedKcalFromKj != null && (
          <button
            type="button"
            onClick={applySuggestedKjFix}
            className="shrink-0 rounded-lg bg-protein px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90"
          >
            一键按 ÷ 4.184 转为 {evaluation.suggestedKcalFromKj} kcal
          </button>
        )}
      </div>

      {statusMessage && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-medium ${
            statusMessage.tone === "ok"
              ? "border-fat/40 bg-fat/10 text-ink"
              : "border-guardrail/40 bg-guardrail/10 text-guardrail"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      <div className="flex justify-end">
        <button type="submit" disabled={submitting} className="btn-primary">
          <Plus size={15} />
          <span>{submitting ? "保存中…" : "添加到个人食物库"}</span>
        </button>
      </div>
    </form>
  );
}
