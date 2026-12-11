export const DB_SCHEMA_VERSION = "2.0.0" as const;

export const USER_PROFILE_COLUMNS =
  "user_id,birth_date,height_cm,sex,bia_offset_pct,cycle_days,train_days_per_cycle,activity_baseline,cycle_anchor_on,cycle_pattern,train_resistance_sets,train_incline_pct,train_speed_kmh,train_cardio_min,rest_incline_pct,rest_speed_kmh,rest_cardio_min,calibration_delta_kcal,plan_started_on,last_calibrated_on,baseline_weight_kg,baseline_bf_pct,last_bf_updated_on,locale,time_zone,time_zone_mode,week_starts_on,unit_system,energy_unit,hour_cycle,theme,reduce_motion,heatmap_palette,dismissed_audit_food_ids,created_at,updated_at" as const;

export const BODY_METRIC_COLUMNS =
  "id,user_id,recorded_on,fasted_weight_kg,inbody_bf_pct,morning_weight_confirmed,waist_cm,chest_cm,hip_cm,shoulder_cm,upper_arm_cm,thigh_cm,calf_cm,created_at,updated_at" as const;

export const NUTRITION_TARGET_COLUMNS =
  "id,user_id,effective_from,rmr_kcal,tdee_kcal,train_kcal,train_protein_g,train_carbs_g,train_fat_g,rest_kcal,rest_protein_g,rest_carbs_g,rest_fat_g,calibration_delta_kcal,reason,created_at,updated_at" as const;

export const FOOD_COLUMNS =
  "id,user_id,slug,source,name,category,kcal_per_100g,protein_g_per_100g,carbs_g_per_100g,fat_g_per_100g,fiber_g_per_100g,source_kcal_per_100g,source_carbs_g_per_100g,carbohydrate_basis,effective_energy_basis,source_energy_method,source_quality,weight_basis,cooked_raw_ratio,serving_description,aliases,archived_at,created_at,updated_at" as const;

export const MEAL_PRESET_COLUMNS =
  "id,user_id,slug,source,name,meal_slot,items,archived_at,created_at,updated_at" as const;

export const DAILY_LOG_COLUMNS =
  "id,user_id,recorded_on,day_type,day_type_overridden,resistance_sets,cardio_min,meal_sections,completed,notes,created_at,updated_at" as const;

export const DAILY_LOG_ITEM_COLUMNS =
  "id,daily_log_id,user_id,meal_slot,sort_order,food_id,is_ad_hoc,legacy_food_ref,food_name_snapshot,food_category_snapshot,weight_basis_snapshot,weight_g,locked,min_weight_g,max_weight_g,dine_out_multiplier,hidden_oil_g,snapshot_kcal,snapshot_protein_g,snapshot_carbs_g,snapshot_fat_g,snapshot_kcal_per_100g,snapshot_protein_g_per_100g,snapshot_carbs_g_per_100g,snapshot_fat_g_per_100g,created_at,updated_at" as const;

export const DAILY_LOG_WITH_ITEMS_SELECT = `${DAILY_LOG_COLUMNS},daily_log_items(${DAILY_LOG_ITEM_COLUMNS})` as const;

export interface UserProfileRow {
  user_id: string;
  birth_date: string;
  height_cm: number;
  sex: "male" | "female";
  bia_offset_pct: number;
  cycle_days: number;
  train_days_per_cycle: number;
  activity_baseline: "sedentary" | "light" | "moderate";
  cycle_anchor_on: string;
  cycle_pattern: Array<"train" | "rest">;
  train_resistance_sets: number;
  train_incline_pct: number;
  train_speed_kmh: number;
  train_cardio_min: number;
  rest_incline_pct: number;
  rest_speed_kmh: number;
  rest_cardio_min: number;
  calibration_delta_kcal: number;
  plan_started_on: string;
  last_calibrated_on: string | null;
  baseline_weight_kg: number;
  baseline_bf_pct: number;
  last_bf_updated_on: string | null;
  locale: "zh-CN" | "en" | null;
  time_zone: string | null;
  time_zone_mode: "auto" | "fixed";
  week_starts_on: number;
  unit_system: "metric" | "imperial";
  energy_unit: "kcal" | "kj";
  hour_cycle: "h12" | "h23";
  theme: "system" | "light" | "dark";
  reduce_motion: boolean | null;
  heatmap_palette: "red-positive" | "green-positive";
  dismissed_audit_food_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface BodyMetricRow {
  id: string;
  user_id: string;
  recorded_on: string;
  fasted_weight_kg: number | null;
  inbody_bf_pct: number | null;
  morning_weight_confirmed: boolean;
  waist_cm: number | null;
  chest_cm: number | null;
  hip_cm: number | null;
  shoulder_cm: number | null;
  upper_arm_cm: number | null;
  thigh_cm: number | null;
  calf_cm: number | null;
  created_at: string;
  updated_at: string;
}

export interface NutritionTargetRow {
  id: string;
  user_id: string;
  effective_from: string;
  rmr_kcal: number;
  tdee_kcal: number;
  train_kcal: number;
  train_protein_g: number;
  train_carbs_g: number;
  train_fat_g: number;
  rest_kcal: number;
  rest_protein_g: number;
  rest_carbs_g: number;
  rest_fat_g: number;
  calibration_delta_kcal: number;
  reason: string;
  created_at: string;
  updated_at: string;
}

export interface FoodRow {
  id: string;
  user_id: string | null;
  slug: string | null;
  source: "system" | "custom";
  name: string;
  category: string;
  kcal_per_100g: number;
  protein_g_per_100g: number;
  carbs_g_per_100g: number;
  fat_g_per_100g: number;
  fiber_g_per_100g: number | null;
  source_kcal_per_100g: number | null;
  source_carbs_g_per_100g: number | null;
  carbohydrate_basis: string;
  effective_energy_basis: string;
  source_energy_method: string;
  source_quality: string;
  weight_basis: "raw" | "cooked" | "ready_to_eat";
  cooked_raw_ratio: number | null;
  serving_description: string | null;
  aliases: string[];
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MealPresetItem {
  meal_slot: string;
  food_id: string;
  food_name: string;
  weight_g: number;
  locked?: boolean;
}

export interface MealPresetRow {
  id: string;
  user_id: string | null;
  slug: string | null;
  source: "system" | "custom";
  name: string;
  meal_slot: "breakfast" | "lunch" | "snack" | "dinner" | "day";
  items: MealPresetItem[];
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DailyLogMealSection {
  id: string;
  name: string;
  ratio: number;
  eating_out_multiplier: boolean;
  hidden_oil_15g: boolean;
}

export interface DailyLogItemRow {
  id: string;
  daily_log_id: string;
  user_id: string;
  meal_slot: string;
  sort_order: number;
  food_id: string | null;
  is_ad_hoc: boolean;
  legacy_food_ref: string | null;
  food_name_snapshot: string;
  food_category_snapshot: string;
  weight_basis_snapshot: "raw" | "cooked" | "ready_to_eat";
  weight_g: number;
  locked: boolean;
  min_weight_g: number | null;
  max_weight_g: number | null;
  dine_out_multiplier: number;
  hidden_oil_g: number;
  snapshot_kcal: number;
  snapshot_protein_g: number;
  snapshot_carbs_g: number;
  snapshot_fat_g: number;
  snapshot_kcal_per_100g: number;
  snapshot_protein_g_per_100g: number;
  snapshot_carbs_g_per_100g: number;
  snapshot_fat_g_per_100g: number;
  created_at: string;
  updated_at: string;
}

export interface DailyLogRow {
  id: string;
  user_id: string;
  recorded_on: string;
  day_type: "train" | "rest";
  day_type_overridden: boolean;
  resistance_sets: number;
  cardio_min: number;
  meal_sections: DailyLogMealSection[];
  completed: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  daily_log_items?: DailyLogItemRow[];
}
