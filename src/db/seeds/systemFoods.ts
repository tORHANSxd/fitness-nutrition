import { GLOBAL_CORE_FOODS, type CatalogFoodItem, type FoodWeightBasis } from "@/domain/globalFoods";

export interface SystemFoodSeed {
  slug: string;
  name: string;
  category: string;
  kcal_per_100g: number;
  protein_g_per_100g: number;
  carbs_g_per_100g: number;
  fat_g_per_100g: number;
  fiber_g_per_100g: number | null;
  weight_basis: "raw" | "cooked" | "ready_to_eat";
  cooked_raw_ratio: number | null;
  aliases: string[];
  serving_description: string | null;
  source: "system";
}

function normalizeBasis(basis: CatalogFoodItem["weightBasis"]): FoodWeightBasis {
  if (basis === "cooked" || basis === "ready_to_eat") return basis;
  return "raw";
}

export const SYSTEM_FOOD_SEEDS: SystemFoodSeed[] = GLOBAL_CORE_FOODS.map((item) => {
  const basis = normalizeBasis(item.weightBasis);
  return {
    slug: item.id,
    name: item.name,
    category: item.category,
    kcal_per_100g: item.kcalPer100g,
    protein_g_per_100g: item.proteinPer100g,
    carbs_g_per_100g: item.carbsPer100g,
    fat_g_per_100g: item.fatPer100g,
    fiber_g_per_100g: item.fiberPer100g ?? null,
    weight_basis: basis === "none" ? "raw" : basis,
    cooked_raw_ratio: item.cookedRawRatio ?? null,
    aliases: item.aliases ?? [],
    serving_description: item.servingDescription ?? null,
    source: "system",
  };
});

function sqlLiteral(value: string | null): string {
  if (value === null) return "NULL";
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlNum(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "NULL";
  return String(value);
}

function sqlTextArray(values: string[]): string {
  if (values.length === 0) return "ARRAY[]::text[]";
  return `ARRAY[${values.map((v) => sqlLiteral(v)).join(", ")}]::text[]`;
}

/**
 * Generates an idempotent PostgreSQL UPSERT statement for system reference foods.
 * Matches only by `slug` and explicitly guards `WHERE public.foods.source = 'system'`
 * so custom user foods can never be overwritten.
 */
export function buildSystemFoodsSeedSql(seeds: SystemFoodSeed[] = SYSTEM_FOOD_SEEDS): string {
  const rows = seeds.map(
    (s) =>
      `  (${sqlLiteral(s.slug)}, NULL, 'system', ${sqlLiteral(s.name)}, ${sqlLiteral(s.category)}, ${sqlNum(s.kcal_per_100g)}, ${sqlNum(s.protein_g_per_100g)}, ${sqlNum(s.carbs_g_per_100g)}, ${sqlNum(s.fat_g_per_100g)}, ${sqlNum(s.fiber_g_per_100g)}, ${sqlLiteral(s.weight_basis)}, ${sqlNum(s.cooked_raw_ratio)}, ${sqlTextArray(s.aliases)}, ${sqlLiteral(s.serving_description)}, ${sqlNum(s.kcal_per_100g)}, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', ${sqlNum(s.carbs_g_per_100g)}, 'food')`,
  );

  return [
    "INSERT INTO public.foods (",
    "  slug, user_id, source, name, category,",
    "  kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g, fiber_g_per_100g,",
    "  weight_basis, cooked_raw_ratio, aliases, serving_description,",
    "  source_kcal_per_100g, source_energy_method, effective_energy_basis, source_quality,",
    "  carbohydrate_basis, source_carbs_g_per_100g, portion_policy",
    ") VALUES",
    rows.join(",\n"),
    "ON CONFLICT (slug) WHERE slug IS NOT NULL DO UPDATE SET",
    "  name = EXCLUDED.name,",
    "  category = EXCLUDED.category,",
    "  kcal_per_100g = EXCLUDED.kcal_per_100g,",
    "  protein_g_per_100g = EXCLUDED.protein_g_per_100g,",
    "  carbs_g_per_100g = EXCLUDED.carbs_g_per_100g,",
    "  fat_g_per_100g = EXCLUDED.fat_g_per_100g,",
    "  fiber_g_per_100g = EXCLUDED.fiber_g_per_100g,",
    "  weight_basis = EXCLUDED.weight_basis,",
    "  cooked_raw_ratio = EXCLUDED.cooked_raw_ratio,",
    "  aliases = EXCLUDED.aliases,",
    "  serving_description = EXCLUDED.serving_description,",
    "  source_kcal_per_100g = EXCLUDED.source_kcal_per_100g,",
    "  source_carbs_g_per_100g = EXCLUDED.source_carbs_g_per_100g",
    "WHERE public.foods.source = 'system';",
  ].join("\n");
}
