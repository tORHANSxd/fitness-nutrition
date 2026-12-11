"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { NumericInput } from "@/components/NumericInput";
import { useApp } from "@/components/app/AppProvider";
import { calculateWeightTrend, evaluateCalibration } from "@/domain/calibration";
import {
  calculateDailyTargets,
  type ActivityBaseline,
  type Sex,
} from "@/domain/metabolism";
import { addDays } from "@/lib/dateTime";

export function BodyCalibrationWorkspace() {
  const {
    applyCalibration,
    bodyLogs,
    deleteBodyEntry,
    engineState,
    recordMorningWeight,
    refreshTargetsFromWeight,
    today,
    updateProfile,
  } = useApp();

  const profile = engineState.profile;
  const targets = useMemo(() => calculateDailyTargets(profile, today), [profile, today]);

  const [range, setRange] = useState<14 | 30 | 90 | "all">(30);
  const [showEma, setShowEma] = useState(false);
  const [showAllBodyLogs, setShowAllBodyLogs] = useState(false);

  // Quick body log inputs
  const [logDate, setLogDate] = useState(today);
  const [logWeight, setLogWeight] = useState(String(profile.weightKg));
  const [logBodyFat, setLogBodyFat] = useState("");

  const fullTrend = useMemo(
    () =>
      calculateWeightTrend(
        bodyLogs
          .filter((item) => item.weightKg != null && item.weightKg > 0)
          .map((item) => ({ date: item.logDate, weightKg: item.weightKg!, bodyFatPct: item.bodyFatPct })),
      ),
    [bodyLogs],
  );

  const chartData = useMemo(() => {
    if (range === "all") return fullTrend;
    const cutoff = addDays(today, -(range - 1));
    return fullTrend.filter((point) => point.date >= cutoff);
  }, [fullTrend, range, today]);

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

  async function submitBodyLog(e: React.FormEvent) {
    e.preventDefault();
    const w = Number(logWeight);
    if (!Number.isFinite(w) || w < 25 || w > 250) return;
    const bfParsed = logBodyFat.trim() === "" ? undefined : Number(logBodyFat);
    const bodyFatPct = bfParsed != null && Number.isFinite(bfParsed) && bfParsed >= 3 && bfParsed <= 60 ? bfParsed : undefined;
    await recordMorningWeight({ date: logDate, weightKg: w, bodyFatPct });
    setLogBodyFat("");
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* 1. 14-Day Calibration & Guardrail Hero Card */}
      <section
        className={`bento-card lg:col-span-12 ${
          calibrationEval.muscleLossRisk || targets.rest.rmrFloorApplied
            ? "border-guardrail/50 bg-guardrail/[0.04]"
            : calibrationEval.calibrationDue || calibrationEval.bodyFatStale
              ? "border-calibration/50 bg-calibration/[0.04]"
              : ""
        }`}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-calibration/15 px-2.5 py-0.5 text-xs font-bold text-calibration">
                <Sparkles size={12} />
                14天趋势反推校准舱
              </span>
              <span className="tabular-nums text-xs text-muted">
                {calibrationEval.calibrationDue
                  ? `距上次校准已 ${calibrationEval.daysSinceLastCalibration} 天（已到期）`
                  : `距下次校准还有 ${calibrationEval.daysUntilNextCalibration} 天`}
              </span>
              {calibrationEval.bodyFatStale && (
                <span className="rounded-full bg-guardrail/15 px-2.5 py-0.5 text-xs font-semibold text-guardrail">
                  体脂已超 21 天未更新
                </span>
              )}
            </div>

            <h2 className="text-lg font-bold text-ink">{calibrationEval.headline}</h2>
            <p className="text-xs leading-relaxed text-muted">{calibrationEval.detail}</p>

            <div className="flex flex-wrap gap-4 pt-1 tabular-nums text-xs">
              <span>
                当前 7 日均重：
                <strong className="ml-1 text-ink">
                  {calibrationEval.latest7dMean != null ? `${calibrationEval.latest7dMean} kg` : "暂无"}
                </strong>
              </span>
              <span>
                目标周减重：
                <strong className="ml-1 text-ink">
                  {calibrationEval.targetWeeklyLossKg != null ? `${calibrationEval.targetWeeklyLossKg} kg/周 (0.7%)` : "0.7%/周"}
                </strong>
              </span>
              <span>
                实际周速率：
                <strong className="ml-1 text-ink">
                  {calibrationEval.actualWeeklyLossPct != null
                    ? `${calibrationEval.actualWeeklyLossPct}% / 周 (${calibrationEval.actualWeeklyLossKg} kg)`
                    : "需更多连续数据"}
                </strong>
              </span>
              <span>
                当前校准偏移：
                <strong className="ml-1 text-ink">
                  {profile.calibrationDeltaKcal >= 0 ? `+${profile.calibrationDeltaKcal}` : profile.calibrationDeltaKcal} kcal
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {calibrationEval.status === "decrease_150" && (
              <button
                type="button"
                onClick={() => void applyCalibration(-150)}
                className="btn-primary bg-calibration border-calibration text-white"
              >
                <ArrowDownRight size={15} />
                <span>一键下调 -150 kcal</span>
              </button>
            )}

            {calibrationEval.status === "increase_150" && (
              <button
                type="button"
                onClick={() => void applyCalibration(150)}
                className="btn-primary bg-guardrail border-guardrail text-white"
              >
                <ArrowUpRight size={15} />
                <span>一键上调 +150 kcal 碳水</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void refreshTargetsFromWeight()}
              className="btn-secondary text-xs"
            >
              <RefreshCw size={14} />
              <span>按最新体重刷新目标</span>
            </button>

            {profile.calibrationDeltaKcal !== 0 && (
              <button
                type="button"
                onClick={() =>
                  void updateProfile((prev) => ({
                    ...prev,
                    calibrationDeltaKcal: 0,
                    lastCalibratedAt: today,
                  }))
                }
                className="btn-secondary text-xs"
              >
                <RotateCcw size={14} />
                <span>归零校准</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. Weight Trend & 7-Day Rolling Mean Chart */}
      <section className="bento-card space-y-4 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">体重与 7 日移动均线滤波</h2>
            <p className="text-xs text-muted">剔除单日水分/钠盐波动，以 7 日滚动均值作为热量校准基准</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEma((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                showEma ? "border-calibration bg-calibration/15 text-calibration" : "border-line bg-panel text-muted"
              }`}
            >
              EMA7 曲线
            </button>
            <div className="inline-flex rounded-xl border border-line bg-panel p-0.5 text-xs">
              {([14, 30, 90, "all"] as const).map((item) => (
                <button
                  key={String(item)}
                  type="button"
                  onClick={() => setRange(item)}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    range === item ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
                  }`}
                >
                  {item === "all" ? "全部" : `${item}天`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="h-64 w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--color-line))" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v: string) => v.slice(5)}
                  tick={{ fontSize: 11, fill: "rgb(var(--color-muted))" }}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  tick={{ fontSize: 11, fill: "rgb(var(--color-muted))" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgb(var(--color-surface))",
                    borderColor: "rgb(var(--color-line))",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="weightKg"
                  name="晨重 (kg)"
                  stroke="rgb(var(--color-muted-soft))"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  dot={{ r: 2.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="rolling7dMean"
                  name="7日均重 (kg)"
                  stroke="rgb(var(--macro-carbs))"
                  strokeWidth={2.5}
                  dot={false}
                />
                {showEma && (
                  <Line
                    type="monotone"
                    dataKey="ema7d"
                    name="EMA7 (kg)"
                    stroke="rgb(var(--alert-calibration))"
                    strokeWidth={2}
                    dot={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-line text-xs text-muted">
              暂无体重数据，在下方录入第一条晨重即可生成 7 日滤波趋势图
            </div>
          )}
        </div>

        {/* Quick Log Form + Recent History */}
        <form onSubmit={(e) => void submitBodyLog(e)} className="grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          <label className="block">
            <span className="metric-label mb-1 block">日期</span>
            <input type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} className="field tabular-nums" />
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">空腹体重 (kg)</span>
            <input
              type="number"
              step="0.1"
              value={logWeight}
              onChange={(e) => setLogWeight(e.target.value)}
              className="field tabular-nums"
              required
            />
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">InBody 体脂 % (可选)</span>
            <input
              type="number"
              step="0.1"
              placeholder={String(profile.bodyFatPct)}
              value={logBodyFat}
              onChange={(e) => setLogBodyFat(e.target.value)}
              className="field tabular-nums"
            />
          </label>
          <div className="flex items-end">
            <button type="submit" className="btn-primary w-full">
              <CheckCircle2 size={15} />
              <span>保存并同步</span>
            </button>
          </div>
        </form>

        {bodyLogs.length > 0 && (
          <div className="divide-y divide-line rounded-xl border border-line bg-panel/40">
            {(showAllBodyLogs ? bodyLogs : bodyLogs.slice(0, 8)).map((item) => (
              <div key={item.logDate} className="flex items-center justify-between px-3 py-2 text-xs tabular-nums">
                <div className="flex items-center gap-3">
                  <span className="font-medium text-muted">{item.logDate}</span>
                  <span className="font-bold text-ink">{item.weightKg ?? "—"} kg</span>
                  {item.bodyFatPct != null && (
                    <span className="rounded bg-calibration/15 px-1.5 py-0.5 font-semibold text-calibration">
                      BF {item.bodyFatPct}%
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`删除 ${item.logDate} 记录`}
                  onClick={() => void deleteBodyEntry(item.logDate)}
                  className="rounded-lg p-1 text-muted hover:bg-panel hover:text-guardrail"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {bodyLogs.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllBodyLogs((prev) => !prev)}
                className="w-full px-3 py-2 text-center text-xs font-semibold text-muted hover:bg-panel/70 hover:text-ink"
              >
                {showAllBodyLogs ? "收起记录" : `展开全部 ${bodyLogs.length} 条记录`}
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3. Seed Parameters + 3-Model RMR */}
      <section className="bento-card space-y-4 lg:col-span-4">
        <div className="flex items-center gap-2">
          <Sliders size={16} className="text-carbs" />
          <div>
            <h2 className="text-base font-bold text-ink">基础档案与 BIA 修正</h2>
            <p className="text-xs text-muted">实时驱动三模型 RMR 与宏量目标</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block col-span-2">
            <span className="metric-label mb-1 block">出生日期（当前 {targets.rmr.age} 周岁）</span>
            <input
              type="date"
              value={profile.birthDate}
              onChange={(e) => void updateProfile((p) => ({ ...p, birthDate: e.target.value }))}
              className="field tabular-nums"
            />
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">性别</span>
            <select
              value={profile.sex}
              onChange={(e) => void updateProfile((p) => ({ ...p, sex: e.target.value as Sex }))}
              className="field"
            >
              <option value="male">男（东亚公式）</option>
              <option value="female">女</option>
            </select>
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">身高 (cm)</span>
            <NumericInput
              ariaLabel="身高 (cm)"
              value={profile.heightCm}
              min={100}
              max={250}
              decimals={1}
              onCommit={(v) => {
                if (v != null) void updateProfile((p) => ({ ...p, heightCm: v }));
              }}
              className="field tabular-nums"
            />
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">当前体重 (kg)</span>
            <NumericInput
              ariaLabel="当前体重 (kg)"
              value={profile.weightKg}
              min={25}
              max={300}
              decimals={1}
              onCommit={(v) => {
                if (v != null) void updateProfile((p) => ({ ...p, weightKg: v }));
              }}
              className="field tabular-nums"
            />
          </label>
          <label className="block">
            <span className="metric-label mb-1 block">InBody 体脂 (%)</span>
            <NumericInput
              ariaLabel="InBody 体脂 (%)"
              value={profile.bodyFatPct}
              min={3}
              max={65}
              decimals={1}
              onCommit={(v) => {
                if (v != null) {
                  void updateProfile((p) => ({ ...p, bodyFatPct: v, lastBodyFatUpdatedAt: today }));
                }
              }}
              className="field tabular-nums"
            />
          </label>
          <label className="block col-span-2">
            <span className="metric-label mb-1 block">非运动日常基线</span>
            <select
              value={profile.activityBaseline}
              onChange={(e) =>
                void updateProfile((p) => ({ ...p, activityBaseline: e.target.value as ActivityBaseline }))
              }
              className="field"
            >
              <option value="sedentary">久坐办公/学习（步数 &lt; 5,000 步）</option>
              <option value="light">轻度日常活动（5,000 ~ 8,000 步）</option>
              <option value="moderate">中度日常活动（&gt; 8,000 步）</option>
            </select>
          </label>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-panel/60 p-3 text-xs">
          <input
            type="checkbox"
            checked={profile.biaMaleBiasCorrection}
            onChange={(e) =>
              void updateProfile((p) => ({ ...p, biaMaleBiasCorrection: e.target.checked }))
            }
            className="mt-0.5 rounded border-line"
          />
          <div>
            <p className="font-semibold text-ink">BIA 男性保守修正（+1.7% 体脂）</p>
            <p className="mt-0.5 text-muted tabular-nums">
              防止生物电阻抗低估体脂而高估去脂体重；当前计算体脂：{targets.rmr.effectiveBfPct}%（FFM {targets.rmr.ffmKg} kg）
            </p>
          </div>
        </label>

        {/* Three-Model RMR Breakdown */}
        <div className="space-y-2 border-t border-line pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink">三模型交叉静息代谢 (RMR)</span>
            <span className="tabular-nums text-sm font-extrabold text-guardrail">
              {targets.rmr.meanRmr} kcal
            </span>
          </div>
          <div className="space-y-1.5 text-xs tabular-nums">
            <div className="flex justify-between text-muted">
              <span>Mifflin-St Jeor</span>
              <span className="font-semibold text-ink">{targets.rmr.mifflinStJeor} kcal</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Ganpule（东亚人群）</span>
              <span className="font-semibold text-ink">{targets.rmr.ganpule} kcal</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Katch-McArdle（FFM {targets.rmr.ffmKg}kg）</span>
              <span className="font-semibold text-ink">{targets.rmr.katchMcArdle} kcal</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-guardrail/10 px-2.5 py-1.5 text-[11px] font-medium text-guardrail">
            <AlertTriangle size={12} className="shrink-0" />
            <span>硬性护栏：每日目标热量严禁低于 {targets.rmr.rmrFloorKcal} kcal</span>
          </div>
        </div>
      </section>
    </div>
  );
}
