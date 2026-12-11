"use client";

import type { User } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { applyCalibrationStep } from "@/domain/calibration";
import { auditFoodCatalog, type AuditSuggestedFix, type CatalogAuditReport } from "@/domain/foodAuditEngine";
import { GLOBAL_CORE_FOODS, type CatalogFoodItem, type FoodWeightBasis } from "@/domain/globalFoods";
import { createDefaultDailyMealRecord, type DailyMealRecord } from "@/domain/meals";
import type { MetabolismProfile } from "@/domain/metabolism";
import { useZonedToday } from "@/hooks/useZonedToday";
import { deleteBodyLog, loadBodyLogs, mergeLatestBodyMetrics, saveBodyLog, type BodyLog } from "@/lib/bodyLogs";
import { createDefaultEngineState, loadEngineState, saveEngineState, type EngineStateV1 } from "@/lib/engineStorage";
import {
  createUserFood,
  loadDismissedAuditIds,
  loadFoodOverrides,
  loadUserFoods,
  mergeUserFoodDuplicate,
  saveDismissedAuditIds,
  updateUserFood,
  type CreateUserFoodInput,
} from "@/lib/foodStorage";
import { isLocalPreviewUser } from "@/lib/localUser";
import { preferenceCookieValues, preferencesFromRow, type AppPreferences } from "@/lib/preferences";
import { loadProfilePreferences, saveProfilePreferences } from "@/lib/preferencesStorage";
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
  globalFoods: CatalogFoodItem[];
  userFoods: CatalogFoodItem[];
  foodOverrides: CatalogFoodItem[];
  foodAuditReport: CatalogAuditReport;
  dismissedAuditIds: string[];
  activeFoodIssueCount: number;
  updateProfile: (updater: (prev: MetabolismProfile) => MetabolismProfile) => Promise<void>;
  upsertDailyRecord: (date: string, updater: (prev: DailyMealRecord) => DailyMealRecord) => Promise<void>;
  recordMorningWeight: (input: { date: string; weightKg: number; bodyFatPct?: number | null }) => Promise<void>;
  deleteBodyEntry: (logDate: string) => Promise<void>;
  applyCalibration: (deltaKcal: number) => Promise<void>;
  refreshTargetsFromWeight: () => Promise<void>;
  addUserFood: (input: CreateUserFoodInput) => Promise<CatalogFoodItem>;
  applyFoodAuditFix: (foodId: string, fix: AuditSuggestedFix) => Promise<void>;
  batchApplyAutoFixes: () => Promise<number>;
  markFoodWeightBasis: (foodId: string, weightBasis: FoodWeightBasis) => Promise<void>;
  keepFoodAsIs: (foodId: string) => void;
  resetKeepAsIs: () => void;
  mergeDuplicateFood: (sourceFoodId: string, targetFoodId: string) => Promise<void>;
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
  const [userFoods, setUserFoods] = useState<CatalogFoodItem[]>([]);
  const [foodOverrides, setFoodOverrides] = useState<CatalogFoodItem[]>([]);
  const [dismissedAuditIds, setDismissedAuditIds] = useState<string[]>([]);
  const today = useZonedToday(preferences.timeZone);

  useEffect(() => {
    setDismissedAuditIds(loadDismissedAuditIds(user.id));
  }, [user.id]);

  useEffect(() => {
    let cancelled = false;
    setSyncState(isLocalPreviewUser(user) ? "local" : "loading");

    Promise.allSettled([
      loadEngineState(user),
      loadBodyLogs(user),
      loadProfilePreferences(user),
      loadUserFoods(user),
      loadFoodOverrides(user),
    ]).then(
      async ([engineResult, logsResult, prefsResult, foodsResult, overridesResult]) => {
        if (cancelled) return;
        let hasError = false;

        if (engineResult.status === "fulfilled") {
          setEngineState(engineResult.value);
        } else {
          hasError = true;
        }

        if (logsResult.status === "fulfilled") {
          setBodyLogs(logsResult.value);
        } else {
          hasError = true;
        }

        if (foodsResult.status === "fulfilled") {
          setUserFoods(foodsResult.value);
        }

        if (overridesResult.status === "fulfilled") {
          setFoodOverrides(overridesResult.value);
        }

        if (prefsResult.status === "fulfilled") {
          const prefResult = prefsResult.value;
          setPreferences(prefResult.preferences);
          writePreferenceCookies(prefResult.preferences);
          if (prefResult.needsInitialization && !isLocalPreviewUser(user)) {
            try {
              await saveProfilePreferences(user, prefResult.preferences);
            } catch {
              hasError = true;
            }
          }
        } else {
          hasError = true;
        }

        if (!cancelled) {
          setSyncState(isLocalPreviewUser(user) ? "local" : hasError ? "error" : "saved");
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [user]);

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

  const persistEngine = useCallback(
    async (nextState: EngineStateV1) => {
      setEngineState(nextState);
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        await saveEngineState(nextState, user);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch {
        setSyncState("error");
      }
    },
    [user],
  );

  const updateProfile = useCallback(
    async (updater: (prev: MetabolismProfile) => MetabolismProfile) => {
      const nextState: EngineStateV1 = {
        ...engineState,
        profile: updater(engineState.profile),
      };
      await persistEngine(nextState);
    },
    [engineState, persistEngine],
  );

  const upsertDailyRecord = useCallback(
    async (date: string, updater: (prev: DailyMealRecord) => DailyMealRecord) => {
      const existing = engineState.dailyRecords[date] ?? createDefaultDailyMealRecord(date);
      const nextState: EngineStateV1 = {
        ...engineState,
        dailyRecords: {
          ...engineState.dailyRecords,
          [date]: updater(existing),
        },
      };
      await persistEngine(nextState);
    },
    [engineState, persistEngine],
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
        const saved = await saveBodyLog(payload, user);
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
        await saveEngineState({ ...engineState, profile: nextProfile }, user);
        setEngineState((prev) => ({ ...prev, profile: nextProfile }));
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch {
        setSyncState("error");
      }
    },
    [bodyLogs, engineState, user],
  );

  const deleteBodyEntry = useCallback(
    async (logDate: string) => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        await deleteBodyLog(logDate, user);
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
      await updateProfile((prev) => applyCalibrationStep(prev, deltaKcal, today));
    },
    [today, updateProfile],
  );

  const refreshTargetsFromWeight = useCallback(async () => {
    await updateProfile((prev) => mergeLatestBodyMetrics(prev, bodyLogs));
  }, [bodyLogs, updateProfile]);

  const foodAuditReport = useMemo(
    () => auditFoodCatalog([...GLOBAL_CORE_FOODS, ...userFoods, ...foodOverrides], { checkDuplicates: true }),
    [foodOverrides, userFoods],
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
    (foodId: string): CatalogFoodItem | undefined =>
      userFoods.find((item) => item.id === foodId) ?? foodOverrides.find((item) => item.id === foodId),
    [foodOverrides, userFoods],
  );

  const replaceMutableFood = useCallback((updated: CatalogFoodItem) => {
    if (updated.source === "override") {
      setFoodOverrides((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } else {
      setUserFoods((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    }
  }, []);

  const addUserFood = useCallback(
    async (input: CreateUserFoodInput): Promise<CatalogFoodItem> => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const created = await createUserFood(user, input);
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

  const applyFoodAuditFix = useCallback(
    async (foodId: string, fix: AuditSuggestedFix) => {
      const target = findMutableFood(foodId);
      if (!target) return;
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const updated = await updateUserFood(user, target, {
          ...(fix.kcalPer100g !== undefined ? { kcalPer100g: fix.kcalPer100g } : {}),
          ...(fix.proteinPer100g !== undefined ? { proteinPer100g: fix.proteinPer100g } : {}),
          ...(fix.carbsPer100g !== undefined ? { carbsPer100g: fix.carbsPer100g } : {}),
          ...(fix.fatPer100g !== undefined ? { fatPer100g: fix.fatPer100g } : {}),
          ...(fix.weightBasis !== undefined ? { weightBasis: fix.weightBasis } : {}),
        });
        replaceMutableFood(updated);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [findMutableFood, replaceMutableFood, user],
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

    let applied = 0;
    for (const candidate of candidates) {
      if (!candidate.suggestedFix) continue;
      await applyFoodAuditFix(candidate.foodId, candidate.suggestedFix);
      applied += 1;
    }
    return applied;
  }, [applyFoodAuditFix, dismissedSet, foodAuditReport.results]);

  const markFoodWeightBasis = useCallback(
    async (foodId: string, weightBasis: FoodWeightBasis) => {
      const target = findMutableFood(foodId);
      if (!target) return;
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        const updated = await updateUserFood(user, target, { weightBasis });
        replaceMutableFood(updated);
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [findMutableFood, replaceMutableFood, user],
  );

  const keepFoodAsIs = useCallback(
    (foodId: string) => {
      setDismissedAuditIds((prev) => {
        if (prev.includes(foodId)) return prev;
        const next = [...prev, foodId];
        saveDismissedAuditIds(user.id, next);
        return next;
      });
    },
    [user.id],
  );

  const resetKeepAsIs = useCallback(() => {
    setDismissedAuditIds([]);
    saveDismissedAuditIds(user.id, []);
  }, [user.id]);

  const mergeDuplicateFood = useCallback(
    async (sourceFoodId: string, targetFoodId: string) => {
      if (!isLocalPreviewUser(user)) setSyncState("loading");
      try {
        await mergeUserFoodDuplicate(user, sourceFoodId, targetFoodId);
        setUserFoods((prev) => prev.filter((item) => item.id !== sourceFoodId));
        setSyncState(isLocalPreviewUser(user) ? "local" : "saved");
      } catch (error) {
        setSyncState("error");
        throw error;
      }
    },
    [user],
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
        const saved = await saveProfilePreferences(user, normalized);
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
        globalFoods: GLOBAL_CORE_FOODS,
        userFoods,
        foodOverrides,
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
        applyFoodAuditFix,
        batchApplyAutoFixes,
        markFoodWeightBasis,
        keepFoodAsIs,
        resetKeepAsIs,
        mergeDuplicateFood,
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
