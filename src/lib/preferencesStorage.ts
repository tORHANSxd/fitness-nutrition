"use client";

import type { User } from "@supabase/supabase-js";
import { isLocalPreviewUser } from "@/lib/localUser";
import { defaultPreferences, preferencesFromRow, preferencesToRow, type AppPreferences } from "@/lib/preferences";
import { getSupabaseClient } from "@/lib/supabase";

const preferenceColumns = "locale,time_zone,time_zone_mode,week_starts_on,unit_system,energy_unit,hour_cycle,theme,reduce_motion,heatmap_palette";
const LOCAL_PREF_KEY = "fn-preferences-v1";

export async function loadProfilePreferences(user: User): Promise<{ preferences: AppPreferences; needsInitialization: boolean }> {
  const detected = defaultPreferences({ language: navigator.language, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });

  if (isLocalPreviewUser(user)) {
    try {
      const raw = window.localStorage.getItem(LOCAL_PREF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        return { preferences: preferencesFromRow(parsed, detected), needsInitialization: false };
      }
    } catch {
      // ignore local storage parse error
    }
    return { preferences: detected, needsInitialization: false };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return { preferences: detected, needsInitialization: false };
  }

  const { data, error } = await supabase.from("profiles").select(preferenceColumns).eq("id", user.id).maybeSingle();
  if (error) {
    throw error;
  }

  const row = (data ?? {}) as Record<string, unknown>;
  const preferences = preferencesFromRow(row, detected);
  return {
    preferences,
    needsInitialization: data == null
      || row.locale == null
      || row.time_zone == null
      || (preferences.timeZoneMode === "auto" && row.time_zone !== preferences.timeZone)
  };
}

export async function saveProfilePreferences(user: User, preferences: AppPreferences): Promise<AppPreferences> {
  if (isLocalPreviewUser(user)) {
    try {
      window.localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(preferencesToRow(preferences)));
    } catch {
      // ignore storage quota errors
    }
    return preferences;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("设置服务暂不可用，请稍后重试。");
  }

  const { data, error } = await supabase
    .from("profiles")
    .upsert({ id: user.id, ...preferencesToRow(preferences) }, { onConflict: "id" })
    .select(preferenceColumns)
    .single();
  if (error) {
    throw error;
  }
  return preferencesFromRow(data as Record<string, unknown>, preferences);
}
