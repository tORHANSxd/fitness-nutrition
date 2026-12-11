import type { SupabaseClient, User } from "@supabase/supabase-js";
import { readLocalDb, updateLocalDb } from "@/db/localStore";
import {
  mapMetabolismToUserProfileFields,
  mapUserProfileToMetabolism,
  mapUserProfileToPreferences,
} from "@/db/repositories/mappers";
import { USER_PROFILE_COLUMNS, type UserProfileRow } from "@/db/schema";
import { userProfileInputSchema } from "@/db/validators";
import { DEFAULT_METABOLISM_PROFILE, normalizeMetabolismProfile, type MetabolismProfile } from "@/domain/metabolism";
import { isLocalPreviewUser } from "@/lib/localUser";
import { defaultPreferences, preferencesToRow, type AppPreferences } from "@/lib/preferences";
import { getSupabaseClient } from "@/lib/supabase";

export interface LoadedProfileBundle {
  profile: MetabolismProfile;
  preferences: AppPreferences;
  dismissedAuditIds: string[];
  needsPreferenceInit: boolean;
}

function buildDefaultProfileRow(userId: string, detectedPrefs: AppPreferences): UserProfileRow {
  const now = new Date().toISOString();
  return {
    user_id: userId,
    ...mapMetabolismToUserProfileFields(normalizeMetabolismProfile(DEFAULT_METABOLISM_PROFILE)),
    ...preferencesToRow(detectedPrefs),
    dismissed_audit_food_ids: [],
    created_at: now,
    updated_at: now,
  };
}

export async function loadUserProfile(
  user: User,
  client?: SupabaseClient | null,
): Promise<LoadedProfileBundle> {
  const detectedPrefs = defaultPreferences({
    language: typeof navigator !== "undefined" ? navigator.language : "zh-CN",
    timeZone: typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "Asia/Shanghai",
  });

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    const local = readLocalDb(user.id).user_profile;
    if (!local) {
      return {
        profile: normalizeMetabolismProfile(DEFAULT_METABOLISM_PROFILE),
        preferences: detectedPrefs,
        dismissedAuditIds: [],
        needsPreferenceInit: false,
      };
    }
    return {
      profile: mapUserProfileToMetabolism(local),
      preferences: mapUserProfileToPreferences(local, detectedPrefs),
      dismissedAuditIds: Array.isArray(local.dismissed_audit_food_ids) ? local.dismissed_audit_food_ids : [],
      needsPreferenceInit: false,
    };
  }

  const { data, error } = await supabase
    .from("user_profiles")
    .select(USER_PROFILE_COLUMNS)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return {
      profile: normalizeMetabolismProfile(DEFAULT_METABOLISM_PROFILE),
      preferences: detectedPrefs,
      dismissedAuditIds: [],
      needsPreferenceInit: true,
    };
  }

  const row = data as UserProfileRow;
  updateLocalDb(user.id, (prev) => ({ ...prev, user_profile: row }));
  const preferences = mapUserProfileToPreferences(row, detectedPrefs);

  return {
    profile: mapUserProfileToMetabolism(row),
    preferences,
    dismissedAuditIds: Array.isArray(row.dismissed_audit_food_ids) ? row.dismissed_audit_food_ids : [],
    needsPreferenceInit:
      row.locale == null ||
      row.time_zone == null ||
      (preferences.timeZoneMode === "auto" && row.time_zone !== preferences.timeZone),
  };
}

export async function saveMetabolismProfile(
  user: User,
  profile: MetabolismProfile,
  client?: SupabaseClient | null,
): Promise<MetabolismProfile> {
  const normalized = normalizeMetabolismProfile(profile);
  const validated = userProfileInputSchema.parse(mapMetabolismToUserProfileFields(normalized));
  const now = new Date().toISOString();

  updateLocalDb(user.id, (prev) => {
    const base =
      prev.user_profile ??
      buildDefaultProfileRow(
        user.id,
        defaultPreferences({ language: "zh-CN", timeZone: "Asia/Shanghai" }),
      );
    return {
      ...prev,
      user_profile: {
        ...base,
        ...validated,
        updated_at: now,
      },
    };
  });

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    return normalized;
  }

  const { data, error } = await supabase
    .from("user_profiles")
    .upsert({ user_id: user.id, ...validated }, { onConflict: "user_id" })
    .select(USER_PROFILE_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  const savedRow = data as UserProfileRow;
  updateLocalDb(user.id, (prev) => ({ ...prev, user_profile: savedRow }));
  return mapUserProfileToMetabolism(savedRow);
}

export async function saveUserPreferences(
  user: User,
  preferences: AppPreferences,
  client?: SupabaseClient | null,
): Promise<AppPreferences> {
  const prefRow = preferencesToRow(preferences);
  const now = new Date().toISOString();

  updateLocalDb(user.id, (prev) => {
    const base = prev.user_profile ?? buildDefaultProfileRow(user.id, preferences);
    return {
      ...prev,
      user_profile: {
        ...base,
        ...prefRow,
        updated_at: now,
      },
    };
  });

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    return preferences;
  }

  const { data, error } = await supabase
    .from("user_profiles")
    .upsert({ user_id: user.id, ...prefRow }, { onConflict: "user_id" })
    .select(USER_PROFILE_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  const savedRow = data as UserProfileRow;
  updateLocalDb(user.id, (prev) => ({ ...prev, user_profile: savedRow }));
  return mapUserProfileToPreferences(savedRow, preferences);
}

export async function saveDismissedAuditFoodIds(
  user: User,
  ids: string[],
  client?: SupabaseClient | null,
): Promise<string[]> {
  const uniqueIds = Array.from(new Set(ids.filter((id) => typeof id === "string" && id.length > 0)));
  updateLocalDb(user.id, (prev) => {
    const base =
      prev.user_profile ??
      buildDefaultProfileRow(user.id, defaultPreferences({ language: "zh-CN", timeZone: "Asia/Shanghai" }));
    return {
      ...prev,
      user_profile: {
        ...base,
        dismissed_audit_food_ids: uniqueIds,
        updated_at: new Date().toISOString(),
      },
    };
  });

  const supabase = client === undefined ? getSupabaseClient() : client;
  if (isLocalPreviewUser(user) || !supabase) {
    return uniqueIds;
  }

  const { error } = await supabase
    .from("user_profiles")
    .upsert({ user_id: user.id, dismissed_audit_food_ids: uniqueIds }, { onConflict: "user_id" });

  if (error) {
    throw error;
  }
  return uniqueIds;
}
