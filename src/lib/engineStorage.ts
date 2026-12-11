"use client";

import type { User } from "@supabase/supabase-js";
import { createDefaultDailyMealRecord, type DailyMealRecord } from "@/domain/meals";
import { DEFAULT_METABOLISM_PROFILE, normalizeMetabolismProfile, type MetabolismProfile } from "@/domain/metabolism";
import { isLocalPreviewUser } from "@/lib/localUser";
import { getSupabaseClient } from "@/lib/supabase";

export interface EngineStateV1 {
  version: 1;
  profile: MetabolismProfile;
  dailyRecords: Record<string, DailyMealRecord>;
}

const MAX_STORED_DAYS = 90;

function localKey(userId: string): string {
  return `fn-engine-state-v1:${userId}`;
}

export function createDefaultEngineState(): EngineStateV1 {
  return {
    version: 1,
    profile: normalizeMetabolismProfile(DEFAULT_METABOLISM_PROFILE),
    dailyRecords: {},
  };
}

function normalizeDailyRecords(raw: unknown): Record<string, DailyMealRecord> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, MAX_STORED_DAYS);

  const normalized: Record<string, DailyMealRecord> = {};
  for (const [date, value] of entries) {
    const base = createDefaultDailyMealRecord(date);
    if (!value || typeof value !== "object") {
      normalized[date] = base;
      continue;
    }
    const candidate = value as Partial<DailyMealRecord>;
    normalized[date] = {
      date,
      dayTypeOverride: candidate.dayTypeOverride === "training" || candidate.dayTypeOverride === "rest" ? candidate.dayTypeOverride : null,
      slots: {
        breakfast: { ...base.slots.breakfast, ...(candidate.slots?.breakfast ?? {}) },
        snack: { ...base.slots.snack, ...(candidate.slots?.snack ?? {}) },
        lunch: { ...base.slots.lunch, ...(candidate.slots?.lunch ?? {}) },
        dinner: { ...base.slots.dinner, ...(candidate.slots?.dinner ?? {}) },
      },
      customItems: Array.isArray(candidate.customItems)
        ? candidate.customItems.filter((item) => item && typeof item.id === "string" && typeof item.name === "string")
        : [],
    };
  }
  return normalized;
}

export function normalizeEngineState(raw: unknown): EngineStateV1 {
  if (!raw || typeof raw !== "object") {
    return createDefaultEngineState();
  }
  const source = raw as Partial<EngineStateV1>;
  return {
    version: 1,
    profile: normalizeMetabolismProfile(source.profile),
    dailyRecords: normalizeDailyRecords(source.dailyRecords),
  };
}

function readLocalEngineState(userId: string): EngineStateV1 | null {
  try {
    const raw = window.localStorage.getItem(localKey(userId));
    if (!raw) return null;
    return normalizeEngineState(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalEngineState(userId: string, state: EngineStateV1): void {
  try {
    window.localStorage.setItem(localKey(userId), JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadEngineState(user: User): Promise<EngineStateV1> {
  const localCached = readLocalEngineState(user.id);
  if (isLocalPreviewUser(user)) {
    return localCached ?? createDefaultEngineState();
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return localCached ?? createDefaultEngineState();
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  const prefs = (data?.preferences ?? {}) as Record<string, unknown>;
  const remoteState = prefs.metabolismEngineV1 ? normalizeEngineState(prefs.metabolismEngineV1) : (localCached ?? createDefaultEngineState());
  writeLocalEngineState(user.id, remoteState);
  return remoteState;
}

export async function saveEngineState(state: EngineStateV1, user: User): Promise<EngineStateV1> {
  const normalized = normalizeEngineState(state);
  writeLocalEngineState(user.id, normalized);

  if (isLocalPreviewUser(user)) {
    return normalized;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return normalized;
  }

  const { data: existing, error: readError } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", user.id)
    .maybeSingle();

  if (readError) {
    throw readError;
  }

  const nextPreferences = {
    ...((existing?.preferences as Record<string, unknown>) ?? {}),
    metabolismEngineV1: normalized,
  };

  const { error: upsertError } = await supabase
    .from("profiles")
    .upsert({ id: user.id, preferences: nextPreferences }, { onConflict: "id" });

  if (upsertError) {
    throw upsertError;
  }

  return normalized;
}
