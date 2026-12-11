"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  GitMerge,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "@/components/app/AppProvider";
import { getIssueLabel, type FoodAuditResult } from "@/domain/foodAuditEngine";
import { WEIGHT_BASIS_LABELS, type FoodWeightBasis } from "@/domain/globalFoods";

type AuditTab = "abnormal" | "auto_fix" | "manual" | "duplicates" | "pass";

function formatBasis(basis: string): string {
  return WEIGHT_BASIS_LABELS[basis as FoodWeightBasis] ?? basis;
}

function SourceBadge({ source }: { source: FoodAuditResult["source"] }) {
  if (source === "public") {
    return (
      <span className="rounded-md border border-carbs/30 bg-carbs/10 px-1.5 py-0.5 text-[10px] font-semibold text-carbs">
        全局基准
      </span>
    );
  }
  if (source === "override") {
    return (
      <span className="rounded-md border border-calibration/30 bg-calibration/10 px-1.5 py-0.5 text-[10px] font-semibold text-calibration">
        个人覆盖
      </span>
    );
  }
  return (
    <span className="rounded-md border border-protein/30 bg-protein/10 px-1.5 py-0.5 text-[10px] font-semibold text-protein">
      个人库
    </span>
  );
}

export function FoodAuditDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    applyFoodAuditFix,
    batchApplyAutoFixes,
    dismissedAuditIds,
    foodAuditReport,
    keepFoodAsIs,
    markFoodWeightBasis,
    mergeDuplicateFood,
    resetKeepAsIs,
  } = useApp();

  const [tab, setTab] = useState<AuditTab>("abnormal");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [basisChoice, setBasisChoice] = useState<Record<string, "ready_to_eat" | "cooked">>({});

  const dismissedSet = useMemo(() => new Set(dismissedAuditIds), [dismissedAuditIds]);

  const personalResults = useMemo(
    () => foodAuditReport.results.filter((r) => r.source !== "public"),
    [foodAuditReport.results],
  );

  const visibleAbnormal = useMemo(
    () => personalResults.filter((r) => r.verdict !== "PASS" && !dismissedSet.has(r.foodId)),
    [dismissedSet, personalResults],
  );

  const autoFixItems = useMemo(
    () => visibleAbnormal.filter((r) => r.verdict === "AUTO_FIX" && r.suggestedFix != null),
    [visibleAbnormal],
  );

  const manualItems = useMemo(
    () => visibleAbnormal.filter((r) => r.verdict === "MANUAL_REVIEW"),
    [visibleAbnormal],
  );

  const passItems = useMemo(
    () => foodAuditReport.results.filter((r) => r.verdict === "PASS"),
    [foodAuditReport.results],
  );

  const displayedList = useMemo(() => {
    if (tab === "auto_fix") return autoFixItems;
    if (tab === "manual") return manualItems;
    if (tab === "pass") return passItems;
    return visibleAbnormal;
  }, [autoFixItems, manualItems, passItems, tab, visibleAbnormal]);

  if (!open) return null;

  async function handleAdoptFix(item: FoodAuditResult) {
    if (!item.suggestedFix) return;
    setBusyId(item.foodId);
    setFeedback(null);
    try {
      await applyFoodAuditFix(item.foodId, item.suggestedFix);
      setFeedback(`已修正「${item.foodName}」`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "修正失败，请检查网络连接");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkBasis(item: FoodAuditResult) {
    const nextBasis = basisChoice[item.foodId] ?? "ready_to_eat";
    setBusyId(item.foodId);
    setFeedback(null);
    try {
      await markFoodWeightBasis(item.foodId, nextBasis);
      setFeedback(`已将「${item.foodName}」标记为${formatBasis(nextBasis)}`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "状态更新失败");
    } finally {
      setBusyId(null);
    }
  }

  async function handleBatchFix() {
    setBatchBusy(true);
    setFeedback(null);
    try {
      const count = await batchApplyAutoFixes();
      setFeedback(`已批量采纳 ${count} 条自动修正`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "批量修正失败");
    } finally {
      setBatchBusy(false);
    }
  }

  async function handleMerge(sourceId: string, sourceName: string, targetId: string, targetName: string) {
    setBusyId(sourceId);
    setFeedback(null);
    try {
      await mergeDuplicateFood(sourceId, targetId);
      setFeedback(`已将「${sourceName}」的历史引用安全迁移至「${targetName}」并归档`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "合并失败，请重试");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/50 backdrop-blur-xs sm:items-stretch"
      role="dialog"
      aria-modal="true"
      aria-label="食物库体检与一键修复"
    >
      <div className="flex h-[90dvh] w-full flex-col rounded-t-2xl border-t border-line bg-surface shadow-2xl sm:h-full sm:w-[580px] sm:rounded-none sm:rounded-l-2xl sm:border-l sm:border-t-0">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted">Food DB Health Audit</p>
            <h2 className="mt-0.5 text-lg font-bold text-ink">中国买菜 + 生重标准体检</h2>
            <p className="mt-0.5 text-xs text-muted">
              不会静默覆盖个人食物；请确认后采纳修正、标记即食熟重或保留原样
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭食物库体检"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-panel text-ink hover:bg-raised"
          >
            <X size={16} />
          </button>
        </div>

        {/* Summary & Batch Action */}
        <div className="space-y-3 border-b border-line bg-panel/40 px-5 py-3.5">
          <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
            <div className="rounded-xl border border-line bg-surface px-2 py-2">
              <p className="text-[11px] text-muted">待处理异常</p>
              <p className="mt-0.5 text-base font-bold text-protein">{visibleAbnormal.length}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface px-2 py-2">
              <p className="text-[11px] text-muted">可一键修正</p>
              <p className="mt-0.5 text-base font-bold text-carbs">{autoFixItems.length}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface px-2 py-2">
              <p className="text-[11px] text-muted">重复组</p>
              <p className="mt-0.5 text-base font-bold text-calibration">{foodAuditReport.duplicateGroups.length}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface px-2 py-2">
              <p className="text-[11px] text-muted">已通过</p>
              <p className="mt-0.5 text-base font-bold text-fat">{passItems.length}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: "abnormal", label: `全部异常 (${visibleAbnormal.length})` },
                  { id: "auto_fix", label: `一键修正 (${autoFixItems.length})` },
                  { id: "manual", label: `人工复核 (${manualItems.length})` },
                  { id: "duplicates", label: `重复合并 (${foodAuditReport.duplicateGroups.length})` },
                  { id: "pass", label: `正常 (${passItems.length})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    tab === item.id
                      ? "bg-ink text-surface"
                      : "border border-line bg-surface text-muted hover:text-ink"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {autoFixItems.length > 0 && (
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void handleBatchFix()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-carbs px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                <Sparkles size={13} />
                <span>{batchBusy ? "正在修正…" : `批量采纳自动修正 (${autoFixItems.length})`}</span>
              </button>
            )}
          </div>

          {dismissedAuditIds.length > 0 && (
            <div className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] text-muted">
              <span>已保留原样（隐藏） {dismissedAuditIds.length} 条记录</span>
              <button
                type="button"
                onClick={resetKeepAsIs}
                className="font-semibold text-carbs hover:underline"
              >
                恢复全部显示
              </button>
            </div>
          )}

          {feedback && (
            <div className="rounded-xl border border-fat/35 bg-fat/10 px-3 py-2 text-xs font-medium text-ink">
              {feedback}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {tab === "duplicates" ? (
            foodAuditReport.duplicateGroups.length === 0 ? (
              <div className="rounded-2xl border border-line bg-panel/40 p-6 text-center text-xs text-muted">
                <CheckCircle2 size={24} className="mx-auto mb-2 text-fat" />
                个人食物库当前无同名或近义重复条目。
              </div>
            ) : (
              foodAuditReport.duplicateGroups.map((group) => {
                const keepItem = group.items.find((i) => i.id === group.recommendedKeepId) ?? group.items[0];
                const removable = group.items.filter((i) => i.id !== keepItem.id && i.source === "user" && !i.archived);
                return (
                  <article key={group.canonicalKey} className="rounded-2xl border border-line bg-panel/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <GitMerge size={15} className="text-calibration" />
                        <h3 className="text-sm font-bold text-ink">食材组：{group.canonicalKey}</h3>
                      </div>
                      <span className="rounded-lg bg-fat/15 px-2 py-0.5 text-[11px] font-semibold text-fat">
                        推荐保留：{keepItem.name}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {group.items.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-ink">{entry.name}</span>
                            <span className="ml-2 text-[11px] text-muted">
                              [{entry.source === "public" ? "全局基准" : entry.source === "override" ? "覆盖" : "个人"} ·{" "}
                              {formatBasis(entry.weightBasis)} · {entry.kcalPer100g} kcal]
                            </span>
                            {entry.referenceCount > 0 && (
                              <span className="ml-2 rounded bg-panel px-1.5 py-0.5 text-[10px] font-medium text-muted">
                                历史引用 {entry.referenceCount} 次
                              </span>
                            )}
                          </div>
                          {removable.some((r) => r.id === entry.id) && (
                            <button
                              type="button"
                              disabled={busyId === entry.id}
                              onClick={() => void handleMerge(entry.id, entry.name, keepItem.id, keepItem.name)}
                              className="rounded-lg border border-calibration/40 bg-calibration/10 px-2.5 py-1 text-[11px] font-semibold text-calibration hover:bg-calibration/20 disabled:opacity-50"
                            >
                              {busyId === entry.id ? "迁移中…" : "迁移引用并合并归档"}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </article>
                );
              })
            )
          ) : displayedList.length === 0 ? (
            <div className="rounded-2xl border border-line bg-panel/40 p-6 text-center text-xs text-muted">
              <CheckCircle2 size={24} className="mx-auto mb-2 text-fat" />
              当前分栏下没有待处理的食物条目。
            </div>
          ) : (
            displayedList.map((item) => {
              const basisValue = basisChoice[item.foodId] ?? "ready_to_eat";
              const isBusy = busyId === item.foodId;
              return (
                <article key={item.foodId} className="rounded-2xl border border-line bg-panel/40 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SourceBadge source={item.source} />
                        <span className="rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted">
                          {item.category}
                        </span>
                        <span className="rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted">
                          {formatBasis(item.current.weightBasis)}
                        </span>
                      </div>
                      <h3 className="mt-1 text-sm font-bold text-ink">{item.foodName}</h3>
                    </div>

                    <div className="text-right tabular-nums text-xs">
                      <p className="font-bold text-ink">{item.current.kcalPer100g} kcal/100g</p>
                      <p className="text-[11px] text-muted">
                        P {item.current.proteinPer100g} · C {item.current.carbsPer100g} · F {item.current.fatPer100g}
                      </p>
                    </div>
                  </div>

                  {item.issues.length > 0 && (
                    <div className="space-y-1.5">
                      {item.issues.map((issue, idx) => (
                        <div
                          key={`${issue.code}-${idx}`}
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            issue.severity === "error"
                              ? "border-guardrail/35 bg-guardrail/10"
                              : "border-protein/35 bg-protein/10"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-semibold text-ink">
                            {issue.severity === "error" ? (
                              <ShieldAlert size={13} className="text-guardrail" />
                            ) : (
                              <AlertTriangle size={13} className="text-protein" />
                            )}
                            <span>{getIssueLabel(issue.code)}</span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted">{issue.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {item.suggestedFix && (
                    <div className="rounded-xl border border-carbs/30 bg-carbs/10 px-3 py-2 text-xs text-ink">
                      <span className="font-semibold text-carbs">建议修正：</span>
                      <span>{item.suggestedFix.label}</span>
                    </div>
                  )}

                  {item.source !== "public" && item.verdict !== "PASS" && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.suggestedFix && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAdoptFix(item)}
                            className="inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-semibold text-surface hover:opacity-90 disabled:opacity-50"
                          >
                            <Wrench size={12} />
                            <span>{isBusy ? "写入中…" : "采纳修正值"}</span>
                          </button>
                        )}

                        <div className="inline-flex items-center rounded-lg border border-line bg-surface">
                          <select
                            aria-label={`${item.foodName} 即食或熟重类型`}
                            value={basisValue}
                            onChange={(e) =>
                              setBasisChoice((prev) => ({
                                ...prev,
                                [item.foodId]: e.target.value as "ready_to_eat" | "cooked",
                              }))
                            }
                            className="bg-transparent px-2 py-1 text-[11px] font-medium text-ink focus:outline-none"
                          >
                            <option value="ready_to_eat">开袋即食</option>
                            <option value="cooked">熟重</option>
                          </select>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleMarkBasis(item)}
                            className="border-l border-line px-2 py-1 text-[11px] font-semibold text-ink hover:bg-panel disabled:opacity-50"
                          >
                            标记
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => keepFoodAsIs(item.foodId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted hover:text-ink"
                      >
                        <Check size={12} />
                        <span>保留原样</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
