"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Copy, Scale, Utensils, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { summarizeDailyIntake, type DailyMealRecord } from "@/domain/meals";
import { addMonths, formatDateKey, monthGrid, monthKey, weekdayLabels } from "@/lib/dateTime";

interface DateRecordPickerModalProps {
  open: boolean;
  mode: "select" | "copy";
  today: string;
  selectedDate: string;
  weekStartsOn?: number;
  dailyRecords: Record<string, DailyMealRecord>;
  bodyLogDates: Set<string>;
  onClose: () => void;
  onConfirmDate: (date: string) => void;
}

export function DateRecordPickerModal({
  open,
  mode,
  today,
  selectedDate,
  weekStartsOn = 1,
  dailyRecords,
  bodyLogDates,
  onClose,
  onConfirmDate,
}: DateRecordPickerModalProps) {
  const latestCopyableDate = useMemo(() => {
    return (
      Object.values(dailyRecords)
        .filter(
          (rec) =>
            rec.date !== selectedDate &&
            (rec.meals.some((m) => m.items.length > 0) || rec.customItems.length > 0),
        )
        .sort((a, b) => b.date.localeCompare(a.date))[0]?.date ?? null
    );
  }, [dailyRecords, selectedDate]);

  const [viewMonth, setViewMonth] = useState(() => monthKey(selectedDate));
  const [previewDate, setPreviewDate] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === "copy") {
      setViewMonth(monthKey(latestCopyableDate ?? selectedDate));
      setPreviewDate(latestCopyableDate);
    } else {
      setViewMonth(monthKey(selectedDate));
      setPreviewDate(null);
    }
  }, [latestCopyableDate, mode, open, selectedDate]);

  const monthPrefix = viewMonth.slice(0, 7);
  const gridDates = useMemo(() => monthGrid(viewMonth, weekStartsOn), [viewMonth, weekStartsOn]);
  const weekLabels = useMemo(() => weekdayLabels("zh-CN", weekStartsOn), [weekStartsOn]);

  const dayMetaByDate = useMemo(() => {
    const map = new Map<
      string,
      { hasDiet: boolean; kcal: number; itemCount: number; hasBody: boolean }
    >();
    for (const d of gridDates) {
      const rec = dailyRecords[d];
      const hasDiet =
        Boolean(rec) &&
        (rec.meals.some((m) => m.items.length > 0) || rec.customItems.length > 0);
      const intake = hasDiet && rec ? summarizeDailyIntake(rec) : null;
      map.set(d, {
        hasDiet,
        kcal: intake ? Math.round(intake.kcal) : 0,
        itemCount: intake ? intake.itemCount : 0,
        hasBody: bodyLogDates.has(d),
      });
    }
    return map;
  }, [bodyLogDates, dailyRecords, gridDates]);

  if (!open) return null;

  const previewRecord = previewDate ? dailyRecords[previewDate] : null;
  const previewIntake = previewRecord ? summarizeDailyIntake(previewRecord) : null;
  const monthLabel = formatDateKey(viewMonth, "zh-CN", { year: "numeric", month: "long" });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "copy" ? "选择要复制餐食的日期" : "日历选择日期"}
    >
      <div className="flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-2xl sm:max-w-[540px] sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
              {mode === "copy" ? "Copy Meals From Date" : "Calendar & Records"}
            </p>
            <h2 className="mt-0.5 flex items-center gap-2 text-base font-bold text-ink">
              <CalendarDays size={16} className="text-carbs" />
              <span>
                {mode === "copy" ? `从历史日期复制餐食到 ${selectedDate}` : "选择查看或录入的日期"}
              </span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭日期选择器"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-panel text-ink hover:bg-raised"
          >
            <X size={16} />
          </button>
        </div>

        {/* Month controls + Legend */}
        <div className="space-y-2.5 border-b border-line bg-panel/40 px-5 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
              <button
                type="button"
                aria-label="上个月"
                onClick={() => setViewMonth((m) => addMonths(m, -1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-panel hover:text-ink"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="min-w-[104px] text-center text-sm font-bold tabular-nums text-ink">
                {monthLabel}
              </span>
              <button
                type="button"
                aria-label="下个月"
                onClick={() => setViewMonth((m) => addMonths(m, 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-panel hover:text-ink"
              >
                <ChevronRight size={15} />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {mode === "copy" && latestCopyableDate ? (
                <button
                  type="button"
                  onClick={() => {
                    onConfirmDate(latestCopyableDate);
                    onClose();
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-xl bg-ink px-2.5 text-xs font-semibold text-surface hover:opacity-90 tabular-nums"
                >
                  <Copy size={12} />
                  <span>快捷复制最近 ({latestCopyableDate.slice(5)})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setViewMonth(monthKey(today))}
                  className="btn-secondary h-8 min-h-8 px-2.5 text-xs"
                >
                  回到本月
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-fat" />
              <span>有饮食记录（附热量 kcal）</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-calibration" />
              <span>有体重记录</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded border-2 border-ink" />
              <span>当前日期</span>
            </span>
          </div>
        </div>

        {/* Calendar Grid */}
        <div className="overflow-y-auto px-5 py-3 space-y-3">
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-muted">
            {weekLabels.map((label) => (
              <div key={label} className="py-1">
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {gridDates.map((date) => {
              const inMonth = date.startsWith(monthPrefix);
              const meta = dayMetaByDate.get(date) ?? {
                hasDiet: false,
                kcal: 0,
                itemCount: 0,
                hasBody: false,
              };
              const dayNum = Number(date.slice(8, 10));
              const isToday = date === today;
              const isCurrent = date === selectedDate;
              const isPreview = mode === "copy" && date === previewDate;
              const isDisabled = mode === "copy" && (!meta.hasDiet || isCurrent);

              return (
                <button
                  key={date}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => {
                    if (mode === "select") {
                      onConfirmDate(date);
                      onClose();
                    } else {
                      setPreviewDate(date);
                    }
                  }}
                  aria-label={`${date}${meta.hasDiet ? `，饮食 ${meta.kcal} kcal` : ""}${meta.hasBody ? "，有体重记录" : ""}`}
                  className={`relative flex min-h-[54px] flex-col items-center justify-between rounded-xl border px-1 py-1.5 text-xs tabular-nums transition-colors ${
                    isPreview
                      ? "border-ink bg-ink text-surface shadow-sm"
                      : isCurrent
                        ? "border-2 border-ink bg-panel font-bold text-ink"
                        : meta.hasDiet
                          ? "border-fat/45 bg-fat/[0.10] text-ink hover:bg-fat/[0.18]"
                          : "border-line/70 bg-surface text-ink hover:bg-panel/60"
                  } ${!inMonth ? "opacity-45" : ""} ${
                    isDisabled ? "cursor-not-allowed opacity-35 hover:bg-surface" : ""
                  }`}
                >
                  <div className="flex w-full items-center justify-between px-0.5">
                    <span className={`text-[11px] font-bold ${isToday && !isPreview ? "text-carbs" : ""}`}>
                      {dayNum}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {meta.hasDiet && (
                        <span
                          className={`inline-block h-1.5 w-1.5 rounded-full ${
                            isPreview ? "bg-surface" : "bg-fat"
                          }`}
                          title="有饮食记录"
                        />
                      )}
                      {meta.hasBody && (
                        <span
                          className={`inline-block h-1.5 w-1.5 rounded-full ${
                            isPreview ? "bg-amber-300" : "bg-calibration"
                          }`}
                          title="有体重记录"
                        />
                      )}
                    </div>
                  </div>

                  {meta.hasDiet ? (
                    <span
                      className={`text-[10px] font-semibold leading-none ${
                        isPreview ? "text-surface/90" : "text-fat"
                      }`}
                    >
                      {meta.kcal}
                    </span>
                  ) : isToday ? (
                    <span className="text-[9px] font-semibold text-carbs">今</span>
                  ) : meta.hasBody ? (
                    <Scale size={10} className="text-calibration" />
                  ) : (
                    <span className="text-[10px] text-transparent">·</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Preview Box for Copy Mode */}
          {mode === "copy" && (
            <div className="rounded-xl border border-line bg-panel/45 p-3 space-y-2.5">
              {previewDate && previewRecord && previewIntake ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <Utensils size={13} className="text-fat" />
                      <span className="font-bold tabular-nums text-ink">{previewDate}</span>
                      <span className="text-muted tabular-nums">({previewIntake.itemCount} 项)</span>
                    </div>
                    <span className="text-xs font-extrabold tabular-nums text-ink">
                      {previewIntake.kcal} kcal · P {previewIntake.proteinG} / C {previewIntake.carbsG} / F{" "}
                      {previewIntake.fatG}
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px] text-muted">
                    {previewRecord.meals
                      .filter((m) => m.items.length > 0)
                      .map((m) => (
                        <p key={m.id} className="truncate">
                          <strong className="text-ink">{m.name}：</strong>
                          {m.items.map((item) => `${item.name} ${item.grams}g`).join("、")}
                        </p>
                      ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onConfirmDate(previewDate);
                      onClose();
                    }}
                    className="btn-primary w-full h-9 min-h-9 text-xs"
                  >
                    <Copy size={13} />
                    <span>复制 {previewDate} 的餐食到 {selectedDate}</span>
                  </button>
                </>
              ) : (
                <p className="text-center text-xs text-muted py-2">
                  请在上方日历点击带绿点的历史有记录日期，预览后复制到 {selectedDate}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
