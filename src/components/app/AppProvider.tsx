"use client";

import type { User } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  applyMealPresetToDailyLog,
  archiveCustomFood,
  archiveMealPreset,
  batchUpdateCustomFoods,
  buildNutritionTargetInputFromResult,
  createCustomFood,
  deleteBodyMetric,
  exportUserBackupJson,
  importUserBackupJson,
  listAllDailyLogs,
  listBodyMetrics,
  listCatalogFoods,
  listMealPresets,
  listNutritionTargets,
  loadUserProfile,
  mergeDuplicateFood as mergeDuplicateFoodRepo,
  saveDailyLog,
  saveDismissedAuditFoodIds,
  saveMetabolismProfile,
  saveUserPreferences,
  updateCustomFood,
  upsertBodyMetric,
  upsertMealPreset,
  upsertNutritionTarget,
  type CreateCustomFoodInput,
  type UpdateCustomFoodPatch,
} from "@/db/repositories";
import type { MealPresetRow, NutritionTargetRow } from "@/db/schema";
import { applyCalibrationStep } from "@/domain/calibration";
import { auditFoodCatalog, type AuditSuggestedFix, type CatalogAuditReport } from "@/domain/foodAuditEngine";
import { GLOBAL_CORE_FOODS, type CatalogFoodItem, type FoodWeightBasis } from "@/domain/globalFoods";
import { createDefaultDailyMealRecord, type DailyMealRecord } from "@/domain/meals";
import { calculateDailyTargets, resolveCycleDayType, type MetabolismProfile } from "@/domain/metabolism";
import { useZonedToday } from "@/hooks/useZonedToday";
import { mergeLatestBodyMetrics, type BodyLog } from "@/lib/bodyLogs";
import { createDefaultEngineState, type EngineStateV1 } from "@/lib/engineStorage";
import { isLocalPreviewUser } from "@/lib/localUser";
import { preferenceCookieValues, preferencesFromRow, type AppPreferences } from "@/lib/preferences";
import { getSupabaseClient } from "@/lib/supabase";

export type SyncState = "loading" | "saved" | "local" | "error";

interface AppContextValue {
  user: User;
  isLocalMode: boolean;
  today: string;
  preferences: AppPreferences;
  syncState: SyncState;
  engineState: EngineStateV1;
  bodyLogs: BodyLog[];
  nutritionTargets: NutritionTargetRow[];
  globalFoods: CatalogFoodItem[];
  userFoods: CatalogFoodItem[];
  foodOverrides: CatalogFoodItem[];
  mealPresets: MealPresetRow[];
  foodAuditReport: CatalogAuditReport;
  dismissedAuditIds: string[];
  activeFoodIssueCount: number;
  updateProfile: (updater: (prev: MetabolismProfile) => MetabolismProfile) => Promise<void>;
  upsertDailyRecord: (date: string, updater: (prev: DailyMealRecord) => DailyMealRecord) => Promise<void>;
  recordMorningWeight: (input: { date: string; weightKg: number; bodyFatPct?: number | null }) => Promise<void>;
  deleteBodyEntry: (logDate: string) => Promise<void>;
  applyCalibration: (deltaKcal: number) => Promise<void>;
  refreshTargetsFromWeight: () => Promise<void>;
  addUserFood: (input: CreateCustomFoodInput) => Promise<CatalogFoodItem>;
  archiveUserFood: (foodId: string) => Promise<void>;
  applyFoodAuditFix: (foodId: string, fix: AuditSuggestedFix) => Promise<void>;
  batchApplyAutoFixes: () => Promise<number>;
  markFoodWeightBasis: (foodId: string, weightBasis: FoodWeightBasis) => Promise<void>;
  keepFoodAsIs: (foodId: string) => void;
  resetKeepAsIs: () => void;
  mergeDuplicateFood: (sourceFoodId: string, targetFoodId: string) => Promise<void>;
  saveMealAsPreset: (input: {
    name: string;
    mealSlot: "breakfast" | "lunch" | "snack" | "dinner";
    items: MealPresetRow["items"];
  }) => Promise<MealPresetRow>;
  applyMealPreset: (presetId: string, date: string, mealSlot?: string | null) => Promise<void>;
  deleteMealPreset: (presetId: string) => Promise<void>;
  exportBackupJson: () => Promise<string>;
  importBackupJson: (rawJson: string) => Promise<{
    restoredFoods: number;
    restoredBodyMetrics: number;
    restoredTargets: number;
    restoredDailyLogs: number;
  }>;
  updatePreferences: (preferences: AppPreferences) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function writePreferenceCookies(preferences: AppPreferences) {
  const cookieOptions = "Path=/; Max-Age=31536000; SameSite=Lax";
  Object.entries(preferenceCookieValues(preferences)).forEach(([name, value]) => {
    document.cookie = `${name}=${encodeURIComponent(value)}; ${cookieOptions}`;
  });
  document.documentElement.lang = preferences.locale;
  document.documentElement.dataset.theme = preferences.theme;
  document.documentElement.dataset.reduceMotion =
    preferences.reduceMotion == null ? "system" : String(preferences.reduceMotion);
}

export function AppProvider({
  children,
  initialPreferences,
  initialUser,
}: {
  children: ReactNode;
  initialPreferences: AppPreferences;
  initialUser: User;
}) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const [preferences, setPreferences] = useState(initialPreferences);
  const isLocalMode = isLocalPreviewUser(user);
  const [syncState, setSyncState] = useState<SyncState>(isLocalMode ? "local" : "loading");
  const [engineState, setEngineState] = useState<EngineStateV1>(() => createDefaultEngineState());
  const [bodyLogs, setBodyLogs] = useState<BodyLog[]>([]);
  const [nutritionTargets, setNutritionTargets] = useState<NutritionTargetRow[]>([]);
  const [globalFoods, setGlobalFoods] = useState<CatalogFoodItem[]>(GLOBAL_CORE_FOODS);
  const [userFoods, setUserFoods] = useState<CatalogFoodItem[]>([]);
  const [foodSlugToId, setFoodSlugToId] = useState<Map<string, string>>(() => new Map());
  const [mealPresets, setMealPresets] = useState<MealPresetRow[]>([]);
  const [dismissedAuditIds, setDismissedAuditIds] = useState<string[]>([]);
  const today = useZonedToday(preferences.timeZone);
  const engineStateRef = useRef(engineState);
  const dailySaveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const dailySaveSeqRef = useRef<Map<string, number>>(new Map());
  const profileSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const profileSaveSeqRef = useRef(0);

  useEffect(() => {
    engineStateRef.current = engineState;
  }, [engineState]);

  useEffect(() => {
    const dailyTimers = dailySaveTimersRef.current;
    return () => {
      for (const timer of dailyTimers.values()) {
        clearTimeout(timer);
      }
      dailyTimers.clear();
      if (profileSaveTimerRef.current != null) {
        clearTimeout(profileSaveTimerRef.current);
        profileSaveTimerRef.current = null;
      }
    };
  }, []);

  const hydrateAll = useCallback(async (targetUser: User) => {
    const [profileRes, logsRes, catalogRes, dailyLogsRes, presetsRes, targetsRes] = await Promise.allSettled([
      loadUserProfile(targetUser),
      listBodyMetrics(targetUser, 400),
      listCatalogFoods(targetUser),
      listAllDailyLogs(targetUser, 500),
      listMealPresets(targetUser),
      listNutritionTargets(targetUser, 30),
    ]);

    let hasError = false;
    let nextProfile = createDefaultEngineState().profile;

    if (profileRes.status === "fulfilled") {
      const bundle = profileRes.value;
      nextProfile = bundle.profile;
      setPreferences(bundle.preferences);
      writePreferenceCookies(bundle.preferences);
      setDismissedAuditIds(bundle.dismissedAuditIds);
      if (bundle.needsPreferenceInit && !isLocalPreviewUser(targetUser)) {
        try {
          await saveUserPreferences(targetUser, bundle.preferences);
        } catch {
          hasError = true;
        }
      }
    } else {
      hasError = true;
    }

    const nextDailyRecords = dailyLogsRes.status === "fulfilled" ? dailyLogsRes.value : {};
    if (dailyLogsRes.status === "rejected") {
      hasError = true;
    }

    const nextState: EngineStateV1 = {
      version: 1,
      profile: nextProfile,
      dailyRecords: nextDailyRecords,
    };
    engineStateRef.current = nextState;
    setEngineState(nextState);

    if (logsRes.status === "fulfilled") {
      setBodyLogs(logsRes.value);
    } else {
      hasError = true;
    }

    if (catalogRes.status === "fulfilled") {
      setGlobalFoods(catalogRes.value.systemFoods);
      setUserFoods(catalogRes.value.customFoods);
      setFoodSlugToId(catalogRes.value.slugToId);
    } else {
      hasError = true;
    }

    if (presetsRes.status === "fulfilled") {
      setMealPresets(presetsRes.value);
    }

    if (targetsRes.status === "fulfilled") {
      setNutritionTargets(targetsRes.value);
    }

    return hasError;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setSyncState(isLocalPreviewUser(user) ? "local" : "loading");

    hydrateAll(user).then((hasError) => {
      if (!cancelled) {
        setSyncState(isLocalPreviewUser(user) ? "local" : hasError ? "error" : "saved");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [hydrateAll, user]);

  useEffect(() => {
    if (isLocalPreviewUser(user)) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      if (!nextUser) {
        router.replace("/login");
        router.refresh();
        return;
      }
      setUser((current) => (current.id === nextUser.id ? current : nextUser));
    });
    return () => data.subscription.unsubscribe();
  }, [router, user]);

  const updateProfile = useCallback(
    async (updater: (prev: MetabolismProfile) => MetabolismProfile) => {
      const nextProfile = updater(engineStateRef.current.profile);
      const nextState: EngineStateV1 = {
        ...engineStateRef.current,
        profile: nextProfile,
      };
      engineStateRef.current = nextState;
      setEngineState(nextState);

      const seq = profileSaveSeqRef.current + 1;
      profileSaveSeqRef.current = seq;
      if (profileSaveTimerRef.current != null) {
        clearTimeout(profileSaveTimerRef.current);
        profileSaveTimerRef.current = null;
      }

      const persist = async () => {
        if (!isLocalPreviewUser(user)) setSyncState("loading");
        try {
          const saved = await saveMetabolismProfile(user, nextProfile);
          if (profileSaveSeqRef.current !== seq) return;
          setEngineState((prev) => {
            const updated: EngineStateV1 = { ...prev, profile: saved };
            engineStateRef.current = updated;
            return updated;
          });
          setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
        } catch {
          if (profileSaveSeqRef.current === seq) {
            setSyncState("error");
          }
        }
      };

      if (isLocalPreviewUser(user)) {
        await persist();
      } else {
        setSyncState("loading");
        profileSaveTimerRef.current = setTimeout(() => {
          profileSaveTimerRef.current = null;
          void persist();
        }, 450);
      }
    },
    [user],
  );

  const upsertDailyRecord = useCallback(
    async (date: string, updater: (prev: DailyMealRecord) => DailyMealRecord) => {
      const currentSnapshot = engineStateRef.current;
      const existing = currentSnapshot.dailyRecords[date] ?? createDefaultDailyMealRecord(date);
      const nextRecord = updater(existing);
      const nextState: EngineStateV1 = {
        ...currentSnapshot,
        dailyRecords: {
          ...currentSnapshot.dailyRecords,
          [date]: nextRecord,
        },
      };
      engineStateRef.current = nextState;
      setEngineState(nextState);

      const seq = (dailySaveSeqRef.current.get(date) ?? 0) + 1;
      dailySaveSeqRef.current.set(date, seq);
      const existingTimer = dailySaveTimersRef.current.get(date);
      if (existingTimer != null) {
        clearTimeout(existingTimer);
        dailySaveTimersRef.current.delete(date);
      }

      const persist = async () => {
        if (!isLocalPreviewUser(user)) setSyncState("loading");
        try {
          const profileSnapshot = engineStateRef.current.profile;
          const cycleInfo = resolveCycleDayType(profileSnapshot.cycle, date);
          const activeDayType = nextRecord.dayTypeOverride ?? cycleInfo.dayType;
          const resistanceSets =
            activeDayType === "training" ? profileSnapshot.cycle.trainingDay.resistanceSets : 0;
          const cardioMinutes =
            activeDayType === "training"
              ? profileSnapshot.cycle.trainingDay.cardioMinutes
              : profileSnapshot.cycle.restDay.cardioMinutes;

          const savedRecord = await saveDailyLog(user, {
            record: nextRecord,
            resolvedDayType: cycleInfo.dayType,
            resistanceSets,
            cardioMinutes,
            foodIdBySlug: foodSlugToId,
          });

          if (dailySaveSeqRef.current.get(date) !== seq) {
            return;
          }

          const ratioByItemId = new Map<string, number | null>();
          for (const m of nextRecord.meals) {
            for (const it of m.items) {
              if (it.cookedRawRatio !== undefined) {
                ratioByItemId.set(it.id, it.cookedRawRatio ?? null);
              }
            }
          }
          const reconciled: DailyMealRecord = {
            ...savedRecord,
            meals: savedRecord.meals.map((m) => ({
              ...m,
              items: m.items.map((it) =>
                ratioByItemId.has(it.id)
                  ? { ...it, cookedRawRatio: ratioByItemId.get(it.id) ?? null }
                  : it,
              ),
            })),
          };

          setEngineState((prev) => {
            const updated: EngineStateV1 = {
              ...prev,
              dailyRecords: {
                ...prev.dailyRecords,
                [date]: reconciled,
              },
            };
            engineStateRef.current = updated;
            return updated;
          });
          setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
        } catch {
          if (dailySaveSeqRef.current.get(date) === seq) {
            setSyncState("error");
          }
        }
      };

      if (isLocalPreviewUser(user)) {
        await persist();
      } else {
        setSyncState("loading");
        const timer = setTimeout(() => {
          dailySaveTimersRef.current.delete(date);
          void persist();
        }, 450);
        dailySaveTimersRef.current.set(date, timer);
      }
    },
    [foodSlugToId, user],
  );

  const recordMorningWeight = useCallback(
    async (input: { date: string; weightKg: number; bodyFatPct?: number | null }) => {
      const existing = bodyLogs.find((item) => item.logDate === input.date);
      const payload: BodyLog = {
        ...existing,
        logDate: input.date,
        weightKg: Number(input.weightKg.toFixed(2)),
        morningWeightConfirmed: true,
        ...(input.bodyFatPct !== undefined ? { bodyFatPct: input.bodyFatPct } : {}),
      };
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const saved = await upsertBodyMetric(payload, user);
        const nextLogs = [saved, ...bodyLogs.filter((item) => item.logDate !== saved.logDate)].sort((a, b) =>
          b.logDate.localeCompare(a.logDate),
        );
        setBodyLogs(nextLogs);

        const nextProfile: MetabolismProfile = {
          ...engineState.profile,
          weightKg: saved.weightKg ?? engineState.profile.weightKg,
          ...(saved.bodyFatPct != null && saved.bodyFatPct > 0
            ? { bodyFatPct: saved.bodyFatPct, lastBodyFatUpdatedAt: saved.logDate }
            : {}),
        };
        const savedProfile = await saveMetabolismProfile(user, nextProfile);
        setEngineState((prev) => ({ ...prev, profile: savedProfile }));

        const computed = calculateDailyTargets(savedProfile, input.date);
        const savedTarget = await upsertNutritionTarget(
          user,
          buildNutritionTargetInputFromResult(
            input.date,
            computed,
            savedProfile.calibrationDeltaKcal,
            "morning_weight_sync",
          ),
        );
        setNutritionTargets((prev) => [
          savedTarget,
          ...prev.filter((t) => t.effective_from !== savedTarget.effective_from),
        ]);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch {
        setSyncState("error");
      }
    },
    [bodyLogs, engineState.profile, user],
  );

  const deleteBodyEntry = useCallback(
    async (logDate: string) => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        await deleteBodyMetric(logDate, user);
        setBodyLogs((prev) => prev.filter((item) => item.logDate !== logDate));
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch {
        setSyncState("error");
      }
    },
    [user],
  );

  const applyCalibration = useCallback(
    async (deltaKcal: number) => {
      const nextProfile = applyCalibrationStep(engineState.profile, deltaKcal, today);
      setEngineState((prev) => ({ ...prev, profile: nextProfile }));
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const savedProfile = await saveMetabolismProfile(user, nextProfile);
        setEngineState((prev) => ({ ...prev, profile: savedProfile }));
        const computed = calculateDailyTargets(savedProfile, today);
        const savedTarget = await upsertNutritionTarget(
          user,
          buildNutritionTargetInputFromResult(
            today,
            computed,
            savedProfile.calibrationDeltaKcal,
            "14d_calibration",
          ),
        );
        setNutritionTargets((prev) => [
          savedTarget,
          ...prev.filter((t) => t.effective_from !== savedTarget.effective_from),
        ]);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch {
        setSyncState("error");
      }
    },
    [engineState.profile, today, user],
  );

  const refreshTargetsFromWeight = useCallback(async () => {
    await updateProfile((prev) => mergeLatestBodyMetrics(prev, bodyLogs));
  }, [bodyLogs, updateProfile]);

  const foodAuditReport = useMemo(
    () => auditFoodCatalog([...globalFoods, ...userFoods], { checkDuplicates: true }),
    [globalFoods, userFoods],
  );

  const dismissedSet = useMemo(() => new Set(dismissedAuditIds), [dismissedAuditIds]);

  const activeFoodIssueCount = useMemo(
    () =>
      foodAuditReport.results.filter(
        (item) => item.source !== "public" && item.verdict !== "PASS" && !dismissedSet.has(item.foodId),
      ).length,
    [dismissedSet, foodAuditReport.results],
  );

  const findMutableFood = useCallback(
    (foodId: string): CatalogFoodItem | undefined => userFoods.find((item) => item.id === foodId),
    [userFoods],
  );

  const addUserFood = useCallback(
    async (input: CreateCustomFoodInput): Promise<CatalogFoodItem> => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const created = await createCustomFood(user, input);
        setUserFoods((prev) => [created, ...prev]);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
        return created;
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [user],
  );

  const archiveUserFood = useCallback(
    async (foodId: string): Promise<void> => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        await archiveCustomFood(user, foodId);
        setUserFoods((prev) => prev.filter((item) => item.id !== foodId));
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [user],
  );

  const applyFoodAuditFix = useCallback(
    async (foodId: string, fix: AuditSuggestedFix) => {
      const target = findMutableFood(foodId);
      if (!target) return;
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const patch: UpdateCustomFoodPatch = {
          ...(fix.kcalPer100g !== undefined ? { kcalPer100g: fix.kcalPer100g } : {}),
          ...(fix.proteinPer100g !== undefined ? { proteinPer100g: fix.proteinPer100g } : {}),
          ...(fix.carbsPer100g !== undefined ? { carbsPer100g: fix.carbsPer100g } : {}),
          ...(fix.fatPer100g !== undefined ? { fatPer100g: fix.fatPer100g } : {}),
          ...(fix.weightBasis !== undefined ? { weightBasis: fix.weightBasis } : {}),
        };
        const updated = await updateCustomFood(user, target, patch);
        setUserFoods((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [findMutableFood, user],
  );

  const batchApplyAutoFixes = useCallback(async (): Promise<number> => {
    const candidates = foodAuditReport.results.filter(
      (item) =>
        item.source !== "public" &&
        item.verdict === "AUTO_FIX" &&
        item.suggestedFix != null &&
        !dismissedSet.has(item.foodId),
    );
    if (candidates.length === 0) return 0;

    const updates: Array<{ existing: CatalogFoodItem; patch: UpdateCustomFoodPatch }> = [];
    for (const candidate of candidates) {
      const existing = findMutableFood(candidate.foodId);
      if (!existing || !candidate.suggestedFix) continue;
      updates.push({
        existing,
        patch: {
          ...(candidate.suggestedFix.kcalPer100g !== undefined
            ? { kcalPer100g: candidate.suggestedFix.kcalPer100g }
            : {}),
          ...(candidate.suggestedFix.proteinPer100g !== undefined
            ? { proteinPer100g: candidate.suggestedFix.proteinPer100g }
            : {}),
          ...(candidate.suggestedFix.carbsPer100g !== undefined
            ? { carbsPer100g: candidate.suggestedFix.carbsPer100g }
            : {}),
          ...(candidate.suggestedFix.fatPer100g !== undefined
            ? { fatPer100g: candidate.suggestedFix.fatPer100g }
            : {}),
          ...(candidate.suggestedFix.weightBasis !== undefined
            ? { weightBasis: candidate.suggestedFix.weightBasis }
            : {}),
        },
      });
    }
    if (updates.length === 0) return 0;

    if (!isLocalPreviewUser(user)) setSyncState("loading");
    try {
      const updatedCount = await batchUpdateCustomFoods(user, updates);
      const refreshed = await listCatalogFoods(user);
      setGlobalFoods(refreshed.systemFoods);
      setUserFoods(refreshed.customFoods);
      setFoodSlugToId(refreshed.slugToId);
      setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      return updatedCount;
    } catch (error) {
      setSyncState("error");
      throw error;
    }
  }, [dismissedSet, findMutableFood, foodAuditReport.results, user]);

  const markFoodWeightBasis = useCallback(
    async (foodId: string, weightBasis: FoodWeightBasis) => {
      const target = findMutableFood(foodId);
      if (!target) return;
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const updated = await updateCustomFood(user, target, { weightBasis });
        setUserFoods((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [findMutableFood, user],
  );

  const keepFoodAsIs = useCallback(
    (foodId: string) => {
      setDismissedAuditIds((prev) => {
        if (prev.includes(foodId)) return prev;
        const next = [...prev, foodId];
        void saveDismissedAuditFoodIds(user, next);
        return next;
      });
    },
    [user],
  );

  const resetKeepAsIs = useCallback(() => {
    setDismissedAuditIds([]);
    void saveDismissedAuditFoodIds(user, []);
  }, [user]);

  const mergeDuplicateFood = useCallback(
    async (sourceFoodId: string, targetFoodId: string) => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        await mergeDuplicateFoodRepo(user, sourceFoodId, targetFoodId, foodSlugToId);
        setUserFoods((prev) => prev.filter((item) => item.id !== sourceFoodId));
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [foodSlugToId, user],
  );

  const saveMealAsPreset = useCallback(
    async (input: {
      name: string;
      mealSlot: "breakfast" | "lunch" | "snack" | "dinner";
      items: MealPresetRow["items"];
    }) => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const saved = await upsertMealPreset(user, {
          name: input.name,
          meal_slot: input.mealSlot,
          items: input.items,
        });
        setMealPresets((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
        return saved;
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [user],
  );

  const applyMealPreset = useCallback(
    async (presetId: string, date: string, mealSlot?: string | null) => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const cycleInfo = resolveCycleDayType(engineState.profile.cycle, date);
        const updatedRecord = await applyMealPresetToDailyLog(user, {
          recordedOn: date,
          presetId,
          targetMealSlot: mealSlot,
          dayType: cycleInfo.dayType,
        });
        if (updatedRecord) {
          setEngineState((prev) => ({
            ...prev,
            dailyRecords: { ...prev.dailyRecords, [date]: updatedRecord },
          }));
        }
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [engineState.profile.cycle, user],
  );

  const deleteMealPreset = useCallback(
    async (presetId: string) => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        await archiveMealPreset(user, presetId);
        setMealPresets((prev) => prev.filter((p) => p.id !== presetId));
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [user],
  );

  const exportBackupJson = useCallback(async () => exportUserBackupJson(user), [user]);

  const importBackupJson = useCallback(
    async (rawJson: string) => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const summary = await importUserBackupJson(user, rawJson);
        await hydrateAll(user);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
        return summary;
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [hydrateAll, user],
  );

  const updatePreferences = useCallback(
    async (nextPreferences: AppPreferences): Promise<boolean> => {
      const previous = preferences;
      const detectedTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const normalized = preferencesFromRow(
        {
          locale: nextPreferences.locale,
          time_zone: nextPreferences.timeZoneMode === "auto" ? detectedTimeZone : nextPreferences.timeZone,
          time_zone_mode: nextPreferences.timeZoneMode,
          week_starts_on: nextPreferences.weekStartsOn,
          unit_system: nextPreferences.unitSystem,
          energy_unit: nextPreferences.energyUnit,
          hour_cycle: nextPreferences.hourCycle,
          theme: nextPreferences.theme,
          reduce_motion: nextPreferences.reduceMotion,
          heatmap_palette: nextPreferences.heatmapPalette,
        },
        nextPreferences,
      );
      setPreferences(normalized);
      writePreferenceCookies(normalized);
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const saved = await saveUserPreferences(user, normalized);
        setPreferences(saved);
        writePreferenceCookies(saved);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
        return true;
      } catch {
        setPreferences(previous);
        writePreferenceCookies(previous);
        setSyncState("error");
        return false;
      }
    },
    [preferences, user],
  );

  const signOut = useCallback(async () => {
    if (isLocalPreviewUser(user)) return;
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    router.replace("/login");
    router.refresh();
  }, [router, user]);

  return (
    <AppContext.Provider
      value={{
        user,
        isLocalMode,
        today,
        preferences,
        syncState,
        engineState,
        bodyLogs,
        nutritionTargets,
        globalFoods,
        userFoods,
        foodOverrides: [],
        mealPresets,
        foodAuditReport,
        dismissedAuditIds,
        activeFoodIssueCount,
        updateProfile,
        upsertDailyRecord,
        recordMorningWeight,
        deleteBodyEntry,
        applyCalibration,
        refreshTargetsFromWeight,
        addUserFood,
        archiveUserFood,
        applyFoodAuditFix,
        batchApplyAutoFixes,
        markFoodWeightBasis,
        keepFoodAsIs,
        resetKeepAsIs,
        mergeDuplicateFood,
        saveMealAsPreset,
        applyMealPreset,
        deleteMealPreset,
        exportBackupJson,
        importBackupJson,
        updatePreferences,
        signOut,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return context;
}
