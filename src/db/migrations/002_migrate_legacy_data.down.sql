-- Rollback for 002_migrate_legacy_data.up.sql
-- Safely clears migrated rows in the 5-domain tables and removes system/stub foods,
-- preserving all original custom user foods (slug IS NULL).

TRUNCATE TABLE public.daily_log_items, public.daily_logs, public.meal_presets, public.nutrition_targets, public.body_metrics, public.user_profiles;

DELETE FROM public.foods
WHERE source = 'system'
   OR (source = 'custom' AND slug IS NOT NULL);
