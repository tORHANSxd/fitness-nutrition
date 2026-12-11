"use client";

import { CalendarDays, Check, Download, Footprints, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { MealPrepCalculator } from "@/components/MealPrepCalculator";
import { NumericInput } from "@/components/NumericInput";
import { useApp } from "@/components/app/AppProvider";
import {
  DEFAULT_CYCLE_PATTERN,
  calculateAcsmInclineNet,
  calculateDailyTargets,
  type DayType,
} from "@/domain/metabolism";

export function ToolsCycleWorkspace() {
  const { engineState, exportBackupJson, importBackupJson, today, updateProfile } = useApp();
  const profile = engineState.profile;
  const targets = useMemo(() => calculateDailyTargets(profile, today), [profile, today]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupStatus, setBackupStatus] = useState<string>("");
  const [backupError, setBackupError] = useState<string>("");

  // ACSM calculator interactive state
  const [calcWeight, setCalcWeight] = useState(String(profile.weightKg));
  const [calcSpeed, setCalcSpeed] = useState(String(profile.cycle.trainingDay.speedKmh));
  const [calcIncline, setCalcIncline] = useState(String(profile.cycle.trainingDay.inclinePct));
  const [calcMinutes, setCalcMinutes] = useState(String(profile.cycle.trainingDay.cardioMinutes));
  const [appliedHint, setAppliedHint] = useState<string>("");

  const acsm = useMemo(
    () =>
      calculateAcsmInclineNet({
        weightKg: Number(calcWeight) || profile.weightKg,
        speedKmh: Number(calcSpeed) || 0,
        inclinePct: Number(calcIncline) || 0,
        durationMin: Number(calcMinutes) || 0,
      }),
    [calcIncline, calcMinutes, calcSpeed, calcWeight, profile.weightKg],
  );

  function toggleCycleSlot(index: number) {
    void updateProfile((prev) => {
      const nextPattern = [...prev.cycle.pattern];
      nextPattern[index] = nextPattern[index] === "training" ? "rest" : "training";
      return {
        ...prev,
        cycle: { ...prev.cycle, pattern: nextPattern },
      };
    });
  }

  function applyCardioTo(targetDay: DayType) {
    const speedKmh = Math.max(0.5, Number(calcSpeed) || 4.0);
    const inclinePct = Math.max(0, Number(calcIncline) || 10);
    const cardioMinutes = Math.max(0, Math.round(Number(calcMinutes) || 20));

    void updateProfile((prev) => ({
      ...prev,
      cycle: {
        ...prev.cycle,
        ...(targetDay === "training"
          ? { trainingDay: { ...prev.cycle.trainingDay, speedKmh, inclinePct, cardioMinutes } }
          : { restDay: { ...prev.cycle.restDay, speedKmh, inclinePct, cardioMinutes } }),
      },
    }));
    setAppliedHint(targetDay === "training" ? "已应用到训练日爬坡" : "已应用到休息日爬坡");
  }

  async function handleExportBackup() {
    setBackupError("");
    setBackupStatus("");
    try {
      const json = await exportBackupJson();
      const blob = new Blob([json], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `fitness-nutrition-backup-${today}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      setBackupStatus("已导出带 SHA-256 校验和的全量备份文件。");
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "导出备份失败");
    }
  }

  async function handleImportBackup(file: File | undefined) {
    if (!file) return;
    setBackupError("");
    setBackupStatus("");
    try {
      const text = await file.text();
      const summary = await importBackupJson(text);
      setBackupStatus(
        `SHA-256 校验通过，已安全恢复 ${summary.restoredDailyLogs} 天打卡、${summary.restoredBodyMetrics} 条体测与 ${summary.restoredFoods} 项自定义食物。`,
      );
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "备份恢复失败");
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 1. 8-Day "5 Train / 3 Rest" Cycle Configurator */}
      <section className="bento-card space-y-5 lg:col-span-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-panel text-protein">
              <CalendarDays size={18} />
            </span>
            <div>
              <h2 className="text-base font-bold text-ink">8 天“{targets.tdee.trainingDaysInCycle} 练 {targets.tdee.restDaysInCycle} 休”循环排期</h2>
              <p className="text-xs text-muted">点击任意一天可即时切换训练日 / 休息日，动态重算 8 天加权平均 TDEE</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              void updateProfile((prev) => ({
                ...prev,
                cycle: { ...prev.cycle, pattern: [...DEFAULT_CYCLE_PATTERN] },
              }))
            }
            className="btn-secondary text-xs"
          >
            <RotateCcw size={14} />
            <span>恢复默认 5 练 3 休</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {profile.cycle.pattern.map((dayType, idx) => {
            const isTraining = dayType === "training";
            return (
              <button
                key={idx}
                type="button"
                onClick={() => toggleCycleSlot(idx)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-3 text-center transition-colors ${
                  isTraining
                    ? "border-protein/40 bg-protein/10 text-ink hover:bg-protein/20"
                    : "border-carbs/40 bg-carbs/10 text-ink hover:bg-carbs/20"
                }`}
              >
                <span className="font-mono text-[11px] text-muted">Day {idx + 1}</span>
                <span className={`text-xs font-bold ${isTraining ? "text-protein" : "text-carbs"}`}>
                  {isTraining ? "训练日" : "休息日"}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-line pt-4 md:grid-cols-3">
          <label className="block">
            <span className="metric-label mb-1 block">周期 Day 1 起始锚点</span>
            <input
              type="date"
              value={profile.cycle.anchorDate}
              onChange={(e) =>
                void updateProfile((prev) => ({
                  ...prev,
                  cycle: { ...prev.cycle, anchorDate: e.target.value },
                }))
              }
              className="field tabular-nums"
            />
          </label>

          <div className="bento-subpanel space-y-2">
            <p className="text-xs font-bold text-ink">训练日模板参数</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] text-muted">抗阻有效组数</span>
                <NumericInput
                  ariaLabel="抗阻有效组数"
                  min={0}
                  max={100}
                  decimals={0}
                  value={profile.cycle.trainingDay.resistanceSets}
                  onCommit={(v) => {
                    if (v != null) {
                      void updateProfile((p) => ({
                        ...p,
                        cycle: { ...p.cycle, trainingDay: { ...p.cycle.trainingDay, resistanceSets: Math.round(v) } },
                      }));
                    }
                  }}
                  className="field mt-1 tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-muted">爬坡分钟</span>
                <NumericInput
                  ariaLabel="训练日爬坡分钟"
                  min={0}
                  max={300}
                  decimals={0}
                  value={profile.cycle.trainingDay.cardioMinutes}
                  onCommit={(v) => {
                    if (v != null) {
                      void updateProfile((p) => ({
                        ...p,
                        cycle: { ...p.cycle, trainingDay: { ...p.cycle.trainingDay, cardioMinutes: Math.round(v) } },
                      }));
                    }
                  }}
                  className="field mt-1 tabular-nums"
                />
              </label>
            </div>
          </div>

          <div className="bento-subpanel space-y-2">
            <p className="text-xs font-bold text-ink">休息日爬坡参数</p>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[11px] text-muted">坡度 %</span>
                <NumericInput
                  ariaLabel="休息日坡度 %"
                  min={0}
                  max={45}
                  decimals={1}
                  value={profile.cycle.restDay.inclinePct}
                  onCommit={(v) => {
                    if (v != null) {
                      void updateProfile((p) => ({
                        ...p,
                        cycle: { ...p.cycle, restDay: { ...p.cycle.restDay, inclinePct: v } },
                      }));
                    }
                  }}
                  className="field mt-1 tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-muted">速度 km/h</span>
                <NumericInput
                  ariaLabel="休息日速度 km/h"
                  min={0}
                  max={25}
                  decimals={1}
                  value={profile.cycle.restDay.speedKmh}
                  onCommit={(v) => {
                    if (v != null) {
                      void updateProfile((p) => ({
                        ...p,
                        cycle: { ...p.cycle, restDay: { ...p.cycle.restDay, speedKmh: v } },
                      }));
                    }
                  }}
                  className="field mt-1 tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-muted">时长 min</span>
                <NumericInput
                  ariaLabel="休息日爬坡时长 min"
                  min={0}
                  max={300}
                  decimals={0}
                  value={profile.cycle.restDay.cardioMinutes}
                  onCommit={(v) => {
                    if (v != null) {
                      void updateProfile((p) => ({
                        ...p,
                        cycle: { ...p.cycle, restDay: { ...p.cycle.restDay, cardioMinutes: Math.round(v) } },
                      }));
                    }
                  }}
                  className="field mt-1 tabular-nums"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 tabular-nums">
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">训练日 TDEE / 目标摄入</p>
            <p className="mt-1 text-base font-bold text-ink">
              {targets.tdee.trainingTdee} / <span className="text-protein">{targets.training.kcal} kcal</span>
            </p>
          </div>
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">休息日 TDEE / 目标摄入</p>
            <p className="mt-1 text-base font-bold text-ink">
              {targets.tdee.restTdee} / <span className="text-carbs">{targets.rest.kcal} kcal</span>
            </p>
          </div>
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">8 天加权平均 TDEE</p>
            <p className="mt-1 text-base font-bold text-ink">{targets.tdee.weightedAvgTdee} kcal/天</p>
          </div>
        </div>
      </section>

      {/* 2. ACSM Incline Walking Net Calorie Calculator */}
      <section className="bento-card space-y-4 lg:col-span-6">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-panel text-fat">
            <Footprints size={16} />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">ACSM 爬坡净消耗计算器</h2>
            <p className="text-xs text-muted">已扣除静息 3.5 mL/kg/min，拒绝跑步机面板虚标热量</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <label className="block">
            <span className="metric-label mb-1 block">体重 (kg)</span>
            <input
              type="number"
              step="0.1"
              value={calcWeight}
              onChange={(e) => setCalcWeight(e.target.value)}
              className="field tabular-nums"
            />
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">速度 (km/h)</span>
            <input
              type="number"
              step="0.1"
              value={calcSpeed}
              onChange={(e) => setCalcSpeed(e.target.value)}
              className="field tabular-nums"
            />
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">坡度 (%)</span>
            <input
              type="number"
              step="0.5"
              value={calcIncline}
              onChange={(e) => setCalcIncline(e.target.value)}
              className="field tabular-nums"
            />
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">时长 (min)</span>
            <input
              type="number"
              step="1"
              value={calcMinutes}
              onChange={(e) => setCalcMinutes(e.target.value)}
              className="field tabular-nums"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 tabular-nums">
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">净耗氧 Net VO2</p>
            <p className="mt-1 text-base font-bold text-ink">{acsm.netVo2} mL/kg/m</p>
          </div>
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">ACSM 净消耗</p>
            <p className="mt-1 text-base font-bold text-fat">{acsm.netKcal} kcal</p>
          </div>
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">糖原消耗估算</p>
            <p className="mt-1 text-base font-bold text-carbs">{acsm.glycogenGrams} g</p>
          </div>
          <div className="bento-subpanel">
            <p className="text-[11px] text-muted">跑步机虚标差值</p>
            <p className="mt-1 text-base font-bold text-guardrail">+{acsm.inflatedKcal} kcal</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" onClick={() => applyCardioTo("training")} className="btn-secondary text-xs">
            应用到训练日爬坡
          </button>
          <button type="button" onClick={() => applyCardioTo("rest")} className="btn-secondary text-xs">
            应用到休息日爬坡
          </button>
          {appliedHint && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-fat">
              <Check size={13} />
              {appliedHint}
            </span>
          )}
        </div>
      </section>

      {/* 3. Batch Self-Cooked Meal Prep Splitter */}
      <div className="lg:col-span-6">
        <MealPrepCalculator />
      </div>

      {/* 4. Signed JSON Backup & Safe Restore */}
      <section className="bento-card flex flex-col justify-between gap-3 lg:col-span-12 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-panel text-fat">
            <ShieldCheck size={18} />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink">数据安全备份与校验恢复（Schema v2.0.0 · SHA-256）</h2>
            <p className="text-xs text-muted">
              一键导出 5 域全量 JSON 快照；恢复时强制校验 SHA-256 摘要并执行 Zod 边界清洗，拦截篡改或越界数据。
            </p>
            {backupStatus && <p className="mt-1 text-xs font-semibold text-fat">{backupStatus}</p>}
            {backupError && <p className="mt-1 text-xs font-semibold text-guardrail">{backupError}</p>}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void handleImportBackup(file);
            }}
          />
          <button type="button" onClick={() => void handleExportBackup()} className="btn-secondary text-xs">
            <Download size={14} />
            <span>导出签名备份</span>
          </button>
          <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-primary text-xs">
            <Upload size={14} />
            <span>校验并恢复</span>
          </button>
        </div>
      </section>
    </div>
  );
}
