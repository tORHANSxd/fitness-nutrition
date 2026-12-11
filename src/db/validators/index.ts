import { z } from "zod";
import { FOOD_CATEGORIES } from "@/domain/globalFoods";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const finiteNumber = (label: string) =>
  z.number({ message: `${label}必须是有效数字` }).refine((val) => Number.isFinite(val), {
    message: `${label}不能为 NaN 或 Infinity`,
  });

export const isoDateSchema = z.string().regex(isoDateRegex, "日期格式必须为 YYYY-MM-DD");

export const foodWeightBasisSchema = z.enum(["raw", "cooked", "ready_to_eat"]);

export const createFoodInputSchema = z
  .object({
    name: z.string().trim().min(1, "食物名称不能为空").max(160, "食物名称过长"),
    category: z.string().refine((v) => (FOOD_CATEGORIES as readonly string[]).includes(v), "无效的食物分类"),
    kcal_per_100g: finiteNumber("热量").min(0, "热量不能为负数").max(950, "每 100g 热量不能超过 950 kcal（请检查是否误填千焦）"),
    protein_g_per_100g: finiteNumber("蛋白质").min(0, "蛋白质不能为负数").max(105, "每 100g 蛋白质不能超过 105g"),
    carbs_g_per_100g: finiteNumber("碳水").min(0, "碳水不能为负数").max(105, "每 100g 碳水不能超过 105g"),
    fat_g_per_100g: finiteNumber("脂肪").min(0, "脂肪不能为负数").max(105, "每 100g 脂肪不能超过 105g"),
    fiber_g_per_100g: finiteNumber("膳食纤维").min(0).max(100).nullable().optional(),
    weight_basis: foodWeightBasisSchema,
    cooked_raw_ratio: finiteNumber("熟生比").positive().max(20).nullable().optional(),
    serving_description: z.string().max(1000).nullable().optional(),
  })
  .refine(
    (data) => data.protein_g_per_100g + data.carbs_g_per_100g + data.fat_g_per_100g <= 105,
    { message: "每 100g 蛋白质 + 碳水 + 脂肪之和不能超过 105g" },
  );

export const updateFoodPatchSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().trim().min(1).max(160).optional(),
    kcal_per_100g: finiteNumber("热量").min(0).max(950).optional(),
    protein_g_per_100g: finiteNumber("蛋白质").min(0).max(105).optional(),
    carbs_g_per_100g: finiteNumber("碳水").min(0).max(105).optional(),
    fat_g_per_100g: finiteNumber("脂肪").min(0).max(105).optional(),
    weight_basis: foodWeightBasisSchema.optional(),
  })
  .refine(
    (data) => {
      if (
        data.protein_g_per_100g !== undefined &&
        data.carbs_g_per_100g !== undefined &&
        data.fat_g_per_100g !== undefined
      ) {
        return data.protein_g_per_100g + data.carbs_g_per_100g + data.fat_g_per_100g <= 105;
      }
      return true;
    },
    { message: "每 100g 蛋白质 + 碳水 + 脂肪之和不能超过 105g" },
  );

export const bodyMetricInputSchema = z.object({
  recorded_on: isoDateSchema,
  fasted_weight_kg: finiteNumber("体重")
    .min(25, "体重必须在 25 ~ 300 kg 之间")
    .max(300, "体重必须在 25 ~ 300 kg 之间")
    .nullable()
    .optional(),
  inbody_bf_pct: finiteNumber("体脂率")
    .min(3, "体脂率必须在 3% ~ 65% 之间")
    .max(65, "体脂率必须在 3% ~ 65% 之间")
    .nullable()
    .optional(),
  morning_weight_confirmed: z.boolean().default(true),
  waist_cm: finiteNumber("腰围").gt(0).max(300).nullable().optional(),
  chest_cm: finiteNumber("胸围").gt(0).max(300).nullable().optional(),
  hip_cm: finiteNumber("臀围").gt(0).max(300).nullable().optional(),
  shoulder_cm: finiteNumber("肩宽").gt(0).max(300).nullable().optional(),
  upper_arm_cm: finiteNumber("臂围").gt(0).max(300).nullable().optional(),
  thigh_cm: finiteNumber("大腿围").gt(0).max(300).nullable().optional(),
  calf_cm: finiteNumber("小腿围").gt(0).max(300).nullable().optional(),
});

export const userProfileInputSchema = z
  .object({
    birth_date: isoDateSchema,
    height_cm: finiteNumber("身高").min(100).max(250),
    sex: z.enum(["male", "female"]),
    bia_offset_pct: finiteNumber("BIA修正值").min(-10).max(10),
    cycle_days: z.number().int().min(1).max(28),
    train_days_per_cycle: z.number().int().min(0).max(28),
    activity_baseline: z.enum(["sedentary", "light", "moderate"]),
    cycle_anchor_on: isoDateSchema,
    cycle_pattern: z.array(z.enum(["train", "rest"])).min(1).max(28),
    train_resistance_sets: z.number().int().min(0).max(100),
    train_incline_pct: finiteNumber("训练日坡度").min(0).max(45),
    train_speed_kmh: finiteNumber("训练日速度").min(0).max(25),
    train_cardio_min: z.number().int().min(0).max(300),
    rest_incline_pct: finiteNumber("休息日坡度").min(0).max(45),
    rest_speed_kmh: finiteNumber("休息日速度").min(0).max(25),
    rest_cardio_min: z.number().int().min(0).max(300),
    calibration_delta_kcal: z.number().int().min(-1500).max(1500),
    plan_started_on: isoDateSchema,
    last_calibrated_on: isoDateSchema.nullable(),
    baseline_weight_kg: finiteNumber("基准体重").min(25).max(300),
    baseline_bf_pct: finiteNumber("基准体脂率").min(3).max(65),
    last_bf_updated_on: isoDateSchema.nullable(),
  })
  .refine((v) => v.cycle_pattern.length === v.cycle_days && v.train_days_per_cycle <= v.cycle_days, {
    message: "周期天数与循环模板长度必须一致",
  });

export const nutritionTargetInputSchema = z.object({
  effective_from: isoDateSchema,
  rmr_kcal: finiteNumber("RMR").gt(0).max(10000),
  tdee_kcal: finiteNumber("TDEE").gt(0).max(15000),
  train_kcal: finiteNumber("训练日热量").gt(0).max(15000),
  train_protein_g: finiteNumber("训练日蛋白").min(0).max(1000),
  train_carbs_g: finiteNumber("训练日碳水").min(0).max(2000),
  train_fat_g: finiteNumber("训练日脂肪").min(0).max(500),
  rest_kcal: finiteNumber("休息日热量").gt(0).max(15000),
  rest_protein_g: finiteNumber("休息日蛋白").min(0).max(1000),
  rest_carbs_g: finiteNumber("休息日碳水").min(0).max(2000),
  rest_fat_g: finiteNumber("休息日脂肪").min(0).max(500),
  calibration_delta_kcal: z.number().int().min(-1500).max(1500),
  reason: z.string().min(1).max(120),
});

export const dailyLogItemInputSchema = z.object({
  id: z.string().min(1).optional(),
  meal_slot: z.string().min(1).max(64),
  sort_order: z.number().int().min(0).max(500),
  food_id: z.string().uuid().nullable(),
  is_ad_hoc: z.boolean(),
  legacy_food_ref: z.string().max(200).nullable().optional(),
  food_name_snapshot: z.string().trim().min(1).max(200),
  food_category_snapshot: z.string().min(1).max(40),
  weight_basis_snapshot: foodWeightBasisSchema,
  weight_g: finiteNumber("摄入克数").min(0).max(10000),
  locked: z.boolean(),
  min_weight_g: finiteNumber("最小克数").min(0).max(10000).nullable().optional(),
  max_weight_g: finiteNumber("最大克数").min(0).max(10000).nullable().optional(),
  dine_out_multiplier: finiteNumber("外食修正系数").min(0.5).max(3.0),
  hidden_oil_g: finiteNumber("隐形油克数").min(0).max(200),
  snapshot_kcal: finiteNumber("快照热量").min(0).max(50000),
  snapshot_protein_g: finiteNumber("快照蛋白").min(0).max(5000),
  snapshot_carbs_g: finiteNumber("快照碳水").min(0).max(5000),
  snapshot_fat_g: finiteNumber("快照脂肪").min(0).max(5000),
  snapshot_kcal_per_100g: finiteNumber("快照百克热量").min(0).max(950),
  snapshot_protein_g_per_100g: finiteNumber("快照百克蛋白").min(0).max(105),
  snapshot_carbs_g_per_100g: finiteNumber("快照百克碳水").min(0).max(105),
  snapshot_fat_g_per_100g: finiteNumber("快照百克脂肪").min(0).max(105),
});

export const dailyLogUpsertSchema = z.object({
  recorded_on: isoDateSchema,
  day_type: z.enum(["train", "rest"]),
  day_type_overridden: z.boolean(),
  resistance_sets: z.number().int().min(0).max(100),
  cardio_min: z.number().int().min(0).max(480),
  meal_sections: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      ratio: finiteNumber("餐次比例").min(0).max(1),
      eating_out_multiplier: z.boolean(),
      hidden_oil_15g: z.boolean(),
    }),
  ),
  items: z.array(dailyLogItemInputSchema),
  completed: z.boolean().default(false),
  notes: z.string().max(1000).nullable().optional(),
});

export const mealPresetInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "餐卡名称不能为空").max(120),
  meal_slot: z.enum(["breakfast", "lunch", "snack", "dinner", "day"]),
  items: z.array(
    z.object({
      meal_slot: z.string().min(1),
      food_id: z.string().uuid(),
      food_name: z.string().min(1).max(160),
      weight_g: finiteNumber("餐卡克数").min(0).max(10000),
      locked: z.boolean().optional(),
    }),
  ),
});

export const backupEnvelopeSchema = z.object({
  schemaVersion: z.literal("2.0.0"),
  exportedAt: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/, "无效的 SHA-256 校验和"),
  tables: z.object({
    user_profiles: z.array(userProfileInputSchema.passthrough()).max(1),
    body_metrics: z.array(bodyMetricInputSchema),
    nutrition_targets: z.array(nutritionTargetInputSchema),
    foods: z.array(
      createFoodInputSchema.extend({
        id: z.string().min(1),
        source: z.enum(["system", "custom"]),
        slug: z.string().nullable().optional(),
        archived_at: z.string().nullable().optional(),
      }),
    ),
    meal_presets: z.array(mealPresetInputSchema),
    daily_logs: z.array(dailyLogUpsertSchema),
  }),
});

export type BackupEnvelope = z.infer<typeof backupEnvelopeSchema>;
