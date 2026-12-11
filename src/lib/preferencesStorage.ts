"use client";

import type { User } from "@supabase/supabase-js";
import { loadUserProfile, saveUserPreferences } from "@/db/repositories/profileRepository";
import type { AppPreferences } from "@/lib/preferences";

export async function loadProfilePreferences(
  user: User,
): Promise<{ preferences: AppPreferences; needsInitialization: boolean }> {
  const bundle = await loadUserProfile(user);
  return {
    preferences: bundle.preferences,
    needsInitialization: bundle.needsPreferenceInit,
  };
}

export async function saveProfilePreferences(
  user: User,
  preferences: AppPreferences,
): Promise<AppPreferences> {
  return saveUserPreferences(user, preferences);
}
