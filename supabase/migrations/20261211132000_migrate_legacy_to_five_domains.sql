-- Phase 4: Idempotent System Food Seeds + Lossless Legacy Data Migration + Parity Assertions
-- Runs atomically inside Supabase migration transaction; any parity mismatch triggers automatic rollback.

-- ============================================================================
-- Step 1: Idempotent System Foods Seed (46 China Grocery / Market Reference Foods)
-- Never overwrites source = 'custom' user foods.
-- ============================================================================
INSERT INTO public.foods (
  slug, user_id, source, name, category,
  kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g, fiber_g_per_100g,
  weight_basis, cooked_raw_ratio, aliases, serving_description,
  source_kcal_per_100g, source_energy_method, effective_energy_basis, source_quality,
  carbohydrate_basis, source_carbs_g_per_100g, portion_policy
) VALUES
  ('cn-rice-white-raw', NULL, 'system', '大米/粳米（生）', '主食', 346, 7.7, 77.4, 0.6, 0.6, 'raw', 2.3, ARRAY['粳米', '籼米', '白米', '东北大米']::text[], '《中国食物成分表（第6版）》粳米标一干生重基准（012101）。', 346, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 77.4, 'food'),
  ('cn-brown-rice-raw', NULL, 'system', '糙米/五色糙米（生）', '主食', 347, 7.7, 74.5, 2, 3.4, 'raw', 2.25, ARRAY['糙米', '五色糙米', '十月稻田糙米']::text[], '中国干糙米净生重参考值；电饭煲实测熟生比约 2.25。', 347, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 74.5, 'food'),
  ('cn-oats-raw', NULL, 'system', '纯燕麦片（生）', '主食', 377, 13.5, 65, 7, 10.1, 'raw', NULL, ARRAY['燕麦片', '原味燕麦片', '即食纯燕麦片']::text[], '无糖纯压片燕麦干品生重基准（365~380 kcal/100g）。', 377, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 65, 'food'),
  ('cn-dried-noodle-raw', NULL, 'system', '干挂面（生）', '主食', 348, 10.5, 74.8, 0.7, 0.9, 'raw', 2.4, ARRAY['挂面', '龙须面']::text[], '《中国食物成分表（第6版）》干挂面生重基准（011302）。', 348, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 74.8, 'food'),
  ('cn-fresh-noodle-raw', NULL, 'system', '中式鲜湿切面（生）', '主食', 283, 8.5, 59.5, 1.2, 1.5, 'raw', 1.8, ARRAY['鲜切面', '湿面条', '菜场鲜面条']::text[], '《中国食物成分表（第6版）》切面含水生重基准（011306），区别于干挂面。', 283, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 59.5, 'food'),
  ('cn-beibei-pumpkin-raw', NULL, 'system', '贝贝南瓜（生净肉）', '主食', 90, 2, 20, 0.2, 1.6, 'raw', NULL, ARRAY['贝贝南瓜', '板栗南瓜']::text[], '粉糯高淀粉板栗/贝贝南瓜生净肉基准（85~95 kcal，碳水 19~21g）。', 90, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 20, 'food'),
  ('cn-water-pumpkin-raw', NULL, 'system', '普通中国水南瓜（生净肉）', '蔬菜', 25, 0.7, 5.3, 0.1, 0.8, 'raw', NULL, ARRAY['老南瓜', '水南瓜', '长南瓜']::text[], '普通含水量高的菜场老南瓜/水南瓜生净肉（22~26 kcal，碳水约 5.3g）。', 25, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 5.3, 'food'),
  ('cn-potato-raw', NULL, 'system', '土豆（去皮生）', '主食', 81, 2.6, 17.2, 0.2, 1.1, 'raw', NULL, ARRAY['马铃薯', '土豆', '洋芋']::text[], '《中国食物成分表（第6版）》马铃薯去皮可食部生重基准（021101）。', 81, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 17.2, 'food'),
  ('cn-sweet-potato-raw', NULL, 'system', '红薯/地瓜（去皮生）', '主食', 88, 1.4, 20.1, 0.2, 1.6, 'raw', NULL, ARRAY['红薯', '白薯', '地瓜', '蜜薯']::text[], '中国红薯/甘薯去皮净生重基准（85~95 kcal/100g）。', 88, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 20.1, 'food'),
  ('cn-corn-raw', NULL, 'system', '甜玉米粒（生净粒）', '主食', 93, 3.3, 17.2, 1.2, 2, 'raw', NULL, ARRAY['甜玉米', '玉米粒']::text[], '剥粒后生甜玉米净重（仅计可食玉米粒）。', 93, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 17.2, 'food'),
  ('cn-whole-wheat-bread-rte', NULL, 'system', '全麦面包（开袋即食）', '主食', 246, 9.5, 44, 3.5, 6, 'ready_to_eat', NULL, ARRAY['全麦吐司', '全麦欧包']::text[], '国内无额外高油糖全麦切片面包开袋即食基准，以具体包装营养表为准。', 246, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 44, 'food'),
  ('cn-chicken-breast-raw', NULL, 'system', '鲜切鸡胸肉（生净肉）', '肉类', 116, 23.5, 0.6, 2.2, 0, 'raw', 0.72, ARRAY['鸡胸肉', '生鸡胸肉', '去皮鸡胸肉']::text[], '《中国食物成分表（第6版）》鲜鸡胸脯肉净生重基准（115~133 kcal，P 21.5~24g）。', 116, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0.6, 'food'),
  ('cn-chicken-thigh-skinless-raw', NULL, 'system', '去皮去骨鸡腿肉（生净肉）', '肉类', 134, 19.5, 0, 6.2, 0, 'raw', 0.72, ARRAY['去皮鸡腿肉', '琵琶腿去皮肉']::text[], '去皮去骨鸡腿净生重（130~145 kcal，P 18.5~20g，F 5.5~7g），严禁混用带皮鸡腿。', 134, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0, 'food'),
  ('cn-pork-tenderloin-raw', NULL, 'system', '猪里脊（生纯瘦肉）', '肉类', 144, 20.2, 0, 7, 0, 'raw', 0.75, ARRAY['猪里脊', '猪通脊', '猪瘦肉']::text[], '《中国食物成分表（第6版）》猪里脊净生重基准（143~155 kcal，P 19.6~21g，F 6~7.9g）。', 144, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0, 'food'),
  ('cn-beef-shank-raw', NULL, 'system', '牛腱子（生瘦肉）', '肉类', 116, 21.5, 0, 3.3, 0, 'raw', 0.65, ARRAY['牛腱', '金钱腱', '牛展']::text[], '《中国食物成分表（第6版）》牛腱子生肉基准（106~125 kcal，P 20.2~22.2g，F 2.3~4.2g）。', 116, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0, 'food'),
  ('cn-beef-round-raw', NULL, 'system', '牛霖/牛后腿瘦肉（生）', '肉类', 109, 21, 0.5, 2.6, 0, 'raw', 0.68, ARRAY['牛霖', '和尚头', '瘦牛肉', '牛后腿肉']::text[], '《中国食物成分表（第6版）》牛后腿瘦肉基准（082103），区别于肥牛卷/牛腩。', 109, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0.5, 'food'),
  ('cn-shrimp-raw', NULL, 'system', '鲜虾仁（生净肉）', '肉类', 87, 20, 0.5, 0.6, 0, 'raw', 0.78, ARRAY['虾仁', '基围虾去壳', '青虾仁']::text[], '解冻沥干后无包冰鲜虾仁净生重基准（非泡药保水虾仁）。', 87, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0.5, 'food'),
  ('cn-salmon-raw', NULL, 'system', '三文鱼（生）', '肉类', 184, 20.4, 0, 11.4, 0, 'raw', 0.8, ARRAY['大西洋三文鱼', '三文鱼刺身']::text[], '鲜三文鱼去骨净生重基准。', 184, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0, 'food'),
  ('cn-sea-bass-raw', NULL, 'system', '鲈鱼（生净肉）', '肉类', 105, 18.6, 0, 3.4, 0, 'raw', 0.82, ARRAY['海鲈鱼', '加州鲈鱼']::text[], '《中国食物成分表（第6版）》鲈鱼去头尾内脏骨刺净生重基准。', 105, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0, 'food'),
  ('cn-egg-whole-raw', NULL, 'system', '鸡蛋（去壳生全蛋液）', '肉类', 141, 13.1, 2, 9, 0, 'raw', 1, ARRAY['鸡蛋', '全蛋', '水煮蛋去壳']::text[], '《中国食物成分表（第6版）》鸡蛋代表值（139~144 kcal，约 2 个中号去壳蛋）。', 141, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 2, 'food'),
  ('cn-egg-white-raw', NULL, 'system', '纯鸡蛋白（生）', '肉类', 47, 11, 0.6, 0.1, 0, 'raw', 1, ARRAY['鸡蛋白', '蛋清液']::text[], '去蛋黄纯鸡蛋白生重基准（45~48 kcal，P 10.5~11.6g）。', 47, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0.6, 'food'),
  ('cn-braised-beef-shank-rte', NULL, 'system', '成品卤牛腱（开袋即食）', '肉类', 195, 29.5, 3.5, 7, 0, 'ready_to_eat', 0.65, ARRAY['卤牛腱', '酱牛肉', '盐水牛腱']::text[], '商超即食成品卤牛腱净重（脱水浓缩，蛋白高于生牛腱）。', 195, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 3.5, 'food'),
  ('cn-tofu-north-raw', NULL, 'system', '北豆腐/老豆腐（生）', '豆类', 100, 10.8, 2.8, 5.1, 0.4, 'raw', NULL, ARRAY['北豆腐', '老豆腐', '卤水豆腐']::text[], '《中国食物成分表（第6版）》北豆腐生重基准（98~116 kcal，P 9.2~12.2g）。', 100, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 2.8, 'food'),
  ('cn-tofu-south-raw', NULL, 'system', '南豆腐/嫩豆腐（生）', '豆类', 59, 6, 2.5, 2.8, 0.3, 'raw', NULL, ARRAY['南豆腐', '嫩豆腐', '石膏豆腐']::text[], '《中国食物成分表（第6版）》南豆腐生重基准（57~62 kcal，P 5.7~6.2g）。', 59, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 2.5, 'food'),
  ('cn-tofu-lactone-raw', NULL, 'system', '内酯豆腐（生）', '豆类', 49, 4.8, 3, 2, 0.1, 'raw', NULL, ARRAY['内酯豆腐', '盒装嫩豆腐']::text[], '盒装内酯豆腐生重基准（~50 kcal，P ~4.8g）。', 49, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 3, 'food'),
  ('cn-tofu-sheets-raw', NULL, 'system', '千张/百叶（生）', '豆类', 252, 24.5, 5.5, 14.7, 1, 'raw', NULL, ARRAY['千张', '百叶', '干豆腐']::text[], '《中国食物成分表（第6版）》千张/百叶基准（031509，240~260 kcal）。', 252, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 5.5, 'food'),
  ('cn-dried-yuba-raw', NULL, 'system', '干腐竹（干重）', '豆类', 459, 44.6, 22.3, 21.2, 1, 'raw', 2.8, ARRAY['腐竹', '干腐竹']::text[], '《中国食物成分表（第6版）》干腐竹未泡发干重基准（~459 kcal）。', 459, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 22.3, 'food'),
  ('cn-broccoli-raw', NULL, 'system', '西兰花（生）', '蔬菜', 35, 3.5, 4.3, 0.4, 1.6, 'raw', NULL, ARRAY['绿菜花', '西兰花']::text[], '菜场鲜切西兰花可食部生重基准。', 35, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 4.3, 'food'),
  ('cn-spinach-raw', NULL, 'system', '菠菜（生）', '蔬菜', 24, 2.6, 2.8, 0.3, 1.7, 'raw', NULL, ARRAY['菠菜']::text[], '去根鲜菠菜可食部生重基准。', 24, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 2.8, 'food'),
  ('cn-cabbage-raw', NULL, 'system', '包菜/圆白菜（生）', '蔬菜', 22, 1.5, 3.6, 0.2, 1, 'raw', NULL, ARRAY['包菜', '卷心菜', '甘蓝', '圆白菜']::text[], '鲜包菜生净重基准。', 22, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 3.6, 'food'),
  ('cn-lactuca-raw', NULL, 'system', '油麦菜（生）', '蔬菜', 15, 1.4, 1.4, 0.4, 0.6, 'raw', NULL, ARRAY['油麦菜']::text[], '鲜油麦菜可食部生重基准。', 15, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 1.4, 'food'),
  ('cn-asparagus-raw', NULL, 'system', '芦笋（生）', '蔬菜', 20, 2.2, 2.5, 0.1, 1.9, 'raw', NULL, ARRAY['芦笋']::text[], '鲜芦笋去老根可食部生重基准。', 20, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 2.5, 'food'),
  ('cn-bell-pepper-raw', NULL, 'system', '彩椒/红甜椒（生）', '蔬菜', 25, 1, 4.5, 0.3, 1.6, 'raw', NULL, ARRAY['彩椒', '甜椒']::text[], '去籽彩椒可食部生重基准。', 25, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 4.5, 'food'),
  ('cn-mushroom-raw', NULL, 'system', '白蘑菇/口蘑（生）', '蔬菜', 21, 2.7, 2.2, 0.2, 1, 'raw', NULL, ARRAY['白蘑菇', '口蘑', '双孢菇']::text[], '鲜白蘑菇生重基准。', 21, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 2.2, 'food'),
  ('cn-carrot-raw', NULL, 'system', '胡萝卜（生）', '蔬菜', 37, 1, 7.7, 0.2, 1.1, 'raw', NULL, ARRAY['胡萝卜', '红萝卜']::text[], '去皮胡萝卜生重基准。', 37, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 7.7, 'food'),
  ('cn-tomato-raw', NULL, 'system', '番茄/西红柿（生）', '蔬菜', 19, 0.9, 3.3, 0.2, 0.5, 'raw', NULL, ARRAY['番茄', '西红柿']::text[], '鲜番茄生重基准。', 19, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 3.3, 'food'),
  ('cn-cucumber-raw', NULL, 'system', '黄瓜（生）', '蔬菜', 15, 0.8, 2.4, 0.2, 0.5, 'raw', NULL, ARRAY['黄瓜', '青瓜']::text[], '鲜黄瓜生重基准。', 15, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 2.4, 'food'),
  ('cn-apple-raw', NULL, 'system', '苹果（去核生）', '水果', 53, 0.4, 12.3, 0.2, 1.2, 'raw', NULL, ARRAY['苹果', '富士苹果']::text[], '去核生苹果可食部基准。', 53, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 12.3, 'food'),
  ('cn-banana-raw', NULL, 'system', '香蕉（去皮生）', '水果', 91, 1.4, 20.8, 0.2, 1.2, 'raw', NULL, ARRAY['香蕉']::text[], '去皮香蕉果肉生重基准。', 91, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 20.8, 'food'),
  ('cn-blueberry-raw', NULL, 'system', '蓝莓（生）', '水果', 54, 0.7, 12.1, 0.3, 2.4, 'raw', NULL, ARRAY['蓝莓']::text[], '鲜蓝莓生重基准。', 54, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 12.1, 'food'),
  ('cn-avocado-raw', NULL, 'system', '牛油果（去皮核生）', '水果', 160, 2, 1.8, 14.7, 6.7, 'raw', NULL, ARRAY['牛油果', '鳄梨']::text[], '去皮去核牛油果果肉生重基准（含高膳食纤维）。', 160, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 1.8, 'food'),
  ('cn-greek-yogurt-nonfat-rte', NULL, 'system', '脱脂希腊酸奶（开袋即食）', '乳制品', 57, 10, 3.8, 0.2, 0, 'ready_to_eat', NULL, ARRAY['脱脂希腊酸奶', '希腊酸奶', '无糖酸奶']::text[], '国内无糖脱脂希腊酸奶开袋即食参考基准。', 57, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 3.8, 'food'),
  ('cn-milk-whole-rte', NULL, 'system', '全脂纯牛奶（开袋即食）', '乳制品', 64, 3.2, 4.8, 3.6, 0, 'ready_to_eat', NULL, ARRAY['全脂牛奶', '纯牛奶']::text[], '国内常温/鲜全脂纯牛奶按克称量基准。', 64, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 4.8, 'food'),
  ('cn-almond-rte', NULL, 'system', '原味巴旦木仁（开袋即食）', '坚果', 579, 21.2, 9.1, 49.9, 12.5, 'ready_to_eat', NULL, ARRAY['巴旦木', '扁桃仁']::text[], '原味无壳可食坚果仁基准。', 579, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 9.1, 'food'),
  ('cn-cooking-oil-rte', NULL, 'system', '纯食用油/橄榄油（开袋即食）', '食物配料', 899, 0, 0, 99.9, 0, 'ready_to_eat', NULL, ARRAY['食用油', '橄榄油', '菜籽油', '喷雾油']::text[], '《中国食物成分表（第6版）》纯植物油基准（899 kcal，F 99.9g）；含喷雾油均按纯脂计算。', 899, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 0, 'food'),
  ('cn-whey-protein-rte', NULL, 'system', '乳清蛋白粉（干粉）', '补剂', 390, 76, 8, 6, 0, 'ready_to_eat', NULL, ARRAY['乳清蛋白粉', '蛋白粉']::text[], '按未冲调干粉净重计算，具体品牌口味以包装表为准。', 390, 'food_composition', 'label', 'matched_reference', 'available_excluding_fiber', 8, 'food')
ON CONFLICT (slug) WHERE slug IS NOT NULL DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  kcal_per_100g = EXCLUDED.kcal_per_100g,
  protein_g_per_100g = EXCLUDED.protein_g_per_100g,
  carbs_g_per_100g = EXCLUDED.carbs_g_per_100g,
  fat_g_per_100g = EXCLUDED.fat_g_per_100g,
  fiber_g_per_100g = EXCLUDED.fiber_g_per_100g,
  weight_basis = EXCLUDED.weight_basis,
  cooked_raw_ratio = EXCLUDED.cooked_raw_ratio,
  aliases = EXCLUDED.aliases,
  serving_description = EXCLUDED.serving_description,
  source_kcal_per_100g = EXCLUDED.source_kcal_per_100g,
  source_carbs_g_per_100g = EXCLUDED.source_carbs_g_per_100g
WHERE public.foods.source = 'system';

-- ============================================================================
-- Step 2: Preserve Historical Non-UUID Food References as Archived Stubs
-- (Only stubs whose snapshot satisfies 0..950 kcal & P+C+F <= 105; outliers remain ad-hoc snapshots)
-- ============================================================================
WITH legacy_public_refs AS (
  SELECT DISTINCT ON (e->>'foodId')
    e->>'foodId' AS slug,
    NULLIF(btrim(e->'foodSnapshot'->>'name'), '') AS name,
    CASE
      WHEN e->'foodSnapshot'->>'category' IN ('主食','蔬菜','水果','肉类','豆类','乳制品','补剂','坚果','其他','食物配料')
        THEN e->'foodSnapshot'->>'category'
      ELSE '其他'
    END AS category,
    ROUND(COALESCE((e->'foodSnapshot'->>'kcalPer100g')::numeric, 0), 2) AS kcal_per_100g,
    ROUND(COALESCE((e->'foodSnapshot'->>'proteinPer100g')::numeric, 0), 2) AS protein_g_per_100g,
    ROUND(COALESCE((e->'foodSnapshot'->>'carbsPer100g')::numeric, 0), 2) AS carbs_g_per_100g,
    ROUND(COALESCE((e->'foodSnapshot'->>'fatPer100g')::numeric, 0), 2) AS fat_g_per_100g,
    CASE
      WHEN e->'foodSnapshot'->>'weightBasis' IN ('raw','cooked','ready_to_eat') THEN e->'foodSnapshot'->>'weightBasis'
      ELSE 'raw'
    END AS weight_basis,
    CASE
      WHEN (e->'foodSnapshot'->>'cookedRawRatio')::numeric > 0 THEN (e->'foodSnapshot'->>'cookedRawRatio')::numeric
      ELSE NULL
    END AS cooked_raw_ratio
  FROM public.daily_plans dp,
       jsonb_array_elements(dp.meals) m,
       jsonb_array_elements(COALESCE(m->'entries', '[]'::jsonb)) e
  WHERE (e->>'foodId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (e->>'foodId') LIKE 'public-%'
    AND e ? 'foodSnapshot'
    AND NULLIF(btrim(e->'foodSnapshot'->>'name'), '') IS NOT NULL
  ORDER BY e->>'foodId', dp.plan_date DESC
)
INSERT INTO public.foods (
  slug, user_id, source, name, category,
  kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g,
  weight_basis, cooked_raw_ratio, archived_at,
  source_kcal_per_100g, source_energy_method, effective_energy_basis, source_quality,
  carbohydrate_basis, portion_policy
)
SELECT
  r.slug, NULL, 'system', r.name, r.category,
  r.kcal_per_100g, r.protein_g_per_100g, r.carbs_g_per_100g, r.fat_g_per_100g,
  r.weight_basis, r.cooked_raw_ratio, now(),
  r.kcal_per_100g, 'legacy_unknown', 'macros', 'unverified',
  'unknown', 'food'
FROM legacy_public_refs r
WHERE r.kcal_per_100g BETWEEN 0 AND 950
  AND r.protein_g_per_100g >= 0 AND r.carbs_g_per_100g >= 0 AND r.fat_g_per_100g >= 0
  AND (r.protein_g_per_100g + r.carbs_g_per_100g + r.fat_g_per_100g) <= 105
ON CONFLICT (slug) WHERE slug IS NOT NULL DO NOTHING;

WITH legacy_custom_refs AS (
  SELECT DISTINCT ON (e->>'foodId')
    e->>'foodId' AS slug,
    dp.user_id,
    NULLIF(btrim(e->'foodSnapshot'->>'name'), '') AS name,
    CASE
      WHEN e->'foodSnapshot'->>'category' IN ('主食','蔬菜','水果','肉类','豆类','乳制品','补剂','坚果','其他','食物配料')
        THEN e->'foodSnapshot'->>'category'
      ELSE '其他'
    END AS category,
    ROUND(COALESCE((e->'foodSnapshot'->>'kcalPer100g')::numeric, 0), 2) AS kcal_per_100g,
    ROUND(COALESCE((e->'foodSnapshot'->>'proteinPer100g')::numeric, 0), 2) AS protein_g_per_100g,
    ROUND(COALESCE((e->'foodSnapshot'->>'carbsPer100g')::numeric, 0), 2) AS carbs_g_per_100g,
    ROUND(COALESCE((e->'foodSnapshot'->>'fatPer100g')::numeric, 0), 2) AS fat_g_per_100g,
    CASE
      WHEN e->'foodSnapshot'->>'weightBasis' IN ('raw','cooked','ready_to_eat') THEN e->'foodSnapshot'->>'weightBasis'
      ELSE 'raw'
    END AS weight_basis,
    CASE
      WHEN (e->'foodSnapshot'->>'cookedRawRatio')::numeric > 0 THEN (e->'foodSnapshot'->>'cookedRawRatio')::numeric
      ELSE NULL
    END AS cooked_raw_ratio
  FROM public.daily_plans dp,
       jsonb_array_elements(dp.meals) m,
       jsonb_array_elements(COALESCE(m->'entries', '[]'::jsonb)) e
  WHERE (e->>'foodId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (e->>'foodId') NOT LIKE 'public-%'
    AND e ? 'foodSnapshot'
    AND NULLIF(btrim(e->'foodSnapshot'->>'name'), '') IS NOT NULL
  ORDER BY e->>'foodId', dp.plan_date DESC
)
INSERT INTO public.foods (
  slug, user_id, source, name, category,
  kcal_per_100g, protein_g_per_100g, carbs_g_per_100g, fat_g_per_100g,
  weight_basis, cooked_raw_ratio, archived_at,
  source_kcal_per_100g, source_energy_method, effective_energy_basis, source_quality,
  carbohydrate_basis, portion_policy
)
SELECT
  r.slug, r.user_id, 'custom', r.name, r.category,
  r.kcal_per_100g, r.protein_g_per_100g, r.carbs_g_per_100g, r.fat_g_per_100g,
  r.weight_basis, r.cooked_raw_ratio, now(),
  r.kcal_per_100g, 'legacy_unknown', 'macros', 'unverified',
  'unknown', 'food'
FROM legacy_custom_refs r
WHERE r.kcal_per_100g BETWEEN 0 AND 950
  AND r.protein_g_per_100g >= 0 AND r.carbs_g_per_100g >= 0 AND r.fat_g_per_100g >= 0
  AND (r.protein_g_per_100g + r.carbs_g_per_100g + r.fat_g_per_100g) <= 105
ON CONFLICT (slug) WHERE slug IS NOT NULL DO NOTHING;

-- ============================================================================
-- Step 3: Migrate profiles (+ metabolismEngineV1) -> user_profiles
-- ============================================================================
INSERT INTO public.user_profiles (
  user_id, birth_date, height_cm, sex, bia_offset_pct,
  cycle_days, train_days_per_cycle, activity_baseline, cycle_anchor_on, cycle_pattern,
  train_resistance_sets, train_incline_pct, train_speed_kmh, train_cardio_min,
  rest_incline_pct, rest_speed_kmh, rest_cardio_min,
  calibration_delta_kcal, plan_started_on, last_calibrated_on,
  baseline_weight_kg, baseline_bf_pct, last_bf_updated_on,
  locale, time_zone, time_zone_mode, week_starts_on, unit_system, energy_unit,
  hour_cycle, theme, reduce_motion, heatmap_palette,
  created_at, updated_at
)
SELECT
  p.id AS user_id,
  COALESCE(
    CASE
      WHEN (p.preferences#>>'{metabolismEngineV1,profile,birthDate}') ~ '^\d{4}-\d{2}-\d{2}$'
        THEN (p.preferences#>>'{metabolismEngineV1,profile,birthDate}')::date
      WHEN p.birth_year IS NOT NULL AND p.birth_year BETWEEN 1920 AND 2020
        THEN make_date(p.birth_year, 1, 1)
      ELSE NULL
    END,
    DATE '2002-11-07'
  ) AS birth_date,
  GREATEST(100, LEAST(250, COALESCE(
    (p.preferences#>>'{metabolismEngineV1,profile,heightCm}')::numeric,
    p.height_cm,
    174
  ))) AS height_cm,
  CASE
    WHEN COALESCE(p.preferences#>>'{metabolismEngineV1,profile,sex}', p.sex, 'male') = 'female' THEN 'female'
    ELSE 'male'
  END AS sex,
  CASE
    WHEN COALESCE((p.preferences#>>'{metabolismEngineV1,profile,biaMaleBiasCorrection}')::boolean, false) THEN 1.70
    ELSE 0.00
  END AS bia_offset_pct,
  8 AS cycle_days,
  COALESCE(
    (
      SELECT count(*)::smallint
      FROM jsonb_array_elements_text(COALESCE(p.preferences#>'{metabolismEngineV1,profile,cycle,pattern}', '["training","training","training","rest","training","training","rest","rest"]'::jsonb)) elem
      WHERE elem = 'training'
    ),
    5
  ) AS train_days_per_cycle,
  CASE
    WHEN (p.preferences#>>'{metabolismEngineV1,profile,activityBaseline}') IN ('sedentary', 'light', 'moderate')
      THEN p.preferences#>>'{metabolismEngineV1,profile,activityBaseline}'
    ELSE 'sedentary'
  END AS activity_baseline,
  COALESCE(
    CASE
      WHEN (p.preferences#>>'{metabolismEngineV1,profile,cycle,anchorDate}') ~ '^\d{4}-\d{2}-\d{2}$'
        THEN (p.preferences#>>'{metabolismEngineV1,profile,cycle,anchorDate}')::date
      ELSE NULL
    END,
    DATE '2026-12-07'
  ) AS cycle_anchor_on,
  COALESCE(
    (
      SELECT CASE
        WHEN count(*) = 8 THEN array_agg(CASE WHEN elem = 'rest' THEN 'rest' ELSE 'train' END ORDER BY ord)
        ELSE NULL
      END
      FROM jsonb_array_elements_text(p.preferences#>'{metabolismEngineV1,profile,cycle,pattern}') WITH ORDINALITY AS t(elem, ord)
    ),
    ARRAY['train','train','train','rest','train','train','rest','rest']::text[]
  ) AS cycle_pattern,
  COALESCE((p.preferences#>>'{metabolismEngineV1,profile,cycle,trainingDay,resistanceSets}')::smallint, 16),
  COALESCE((p.preferences#>>'{metabolismEngineV1,profile,cycle,trainingDay,inclinePct}')::numeric, 10.0),
  COALESCE((p.preferences#>>'{metabolismEngineV1,profile,cycle,trainingDay,speedKmh}')::numeric, 4.0),
  COALESCE((p.preferences#>>'{metabolismEngineV1,profile,cycle,trainingDay,cardioMinutes}')::smallint, 20),
  COALESCE((p.preferences#>>'{metabolismEngineV1,profile,cycle,restDay,inclinePct}')::numeric, 10.0),
  COALESCE((p.preferences#>>'{metabolismEngineV1,profile,cycle,restDay,speedKmh}')::numeric, 4.5),
  COALESCE((p.preferences#>>'{metabolismEngineV1,profile,cycle,restDay,cardioMinutes}')::smallint, 40),
  COALESCE((p.preferences#>>'{metabolismEngineV1,profile,calibrationDeltaKcal}')::integer, 0),
  COALESCE(
    CASE
      WHEN (p.preferences#>>'{metabolismEngineV1,profile,planStartDate}') ~ '^\d{4}-\d{2}-\d{2}$'
        THEN (p.preferences#>>'{metabolismEngineV1,profile,planStartDate}')::date
      ELSE NULL
    END,
    DATE '2026-12-07'
  ) AS plan_started_on,
  CASE
    WHEN (p.preferences#>>'{metabolismEngineV1,profile,lastCalibratedAt}') ~ '^\d{4}-\d{2}-\d{2}$'
      THEN (p.preferences#>>'{metabolismEngineV1,profile,lastCalibratedAt}')::date
    ELSE NULL
  END AS last_calibrated_on,
  GREATEST(25, LEAST(300, COALESCE(
    (p.preferences#>>'{metabolismEngineV1,profile,weightKg}')::numeric,
    p.starting_weight_kg,
    88.5
  ))) AS baseline_weight_kg,
  GREATEST(3, LEAST(65, COALESCE(
    (p.preferences#>>'{metabolismEngineV1,profile,bodyFatPct}')::numeric,
    23.3
  ))) AS baseline_bf_pct,
  CASE
    WHEN (p.preferences#>>'{metabolismEngineV1,profile,lastBodyFatUpdatedAt}') ~ '^\d{4}-\d{2}-\d{2}$'
      THEN (p.preferences#>>'{metabolismEngineV1,profile,lastBodyFatUpdatedAt}')::date
    ELSE NULL
  END AS last_bf_updated_on,
  p.locale,
  p.time_zone,
  p.time_zone_mode,
  p.week_starts_on,
  p.unit_system,
  p.energy_unit,
  p.hour_cycle,
  p.theme,
  p.reduce_motion,
  p.heatmap_palette,
  p.created_at,
  p.updated_at
FROM public.profiles p
ON CONFLICT (user_id) DO NOTHING;

-- ============================================================================
-- Step 4: Migrate body_logs -> body_metrics
-- ============================================================================
INSERT INTO public.body_metrics (
  id, user_id, recorded_on, fasted_weight_kg, inbody_bf_pct, morning_weight_confirmed,
  waist_cm, chest_cm, hip_cm, shoulder_cm, upper_arm_cm, thigh_cm, calf_cm,
  created_at, updated_at
)
SELECT
  b.id,
  b.user_id,
  b.plan_date AS recorded_on,
  CASE WHEN b.weight_kg BETWEEN 25 AND 300 THEN b.weight_kg ELSE NULL END,
  CASE WHEN b.body_fat_pct BETWEEN 3 AND 65 THEN b.body_fat_pct ELSE NULL END,
  COALESCE(b.morning_weight_confirmed, true),
  CASE WHEN b.waist_cm > 0 AND b.waist_cm <= 300 THEN b.waist_cm ELSE NULL END,
  CASE WHEN b.chest_cm > 0 AND b.chest_cm <= 300 THEN b.chest_cm ELSE NULL END,
  CASE WHEN b.hip_cm > 0 AND b.hip_cm <= 300 THEN b.hip_cm ELSE NULL END,
  CASE WHEN b.shoulder_cm > 0 AND b.shoulder_cm <= 300 THEN b.shoulder_cm ELSE NULL END,
  CASE WHEN b.upper_arm_cm > 0 AND b.upper_arm_cm <= 300 THEN b.upper_arm_cm ELSE NULL END,
  CASE WHEN b.thigh_cm > 0 AND b.thigh_cm <= 300 THEN b.thigh_cm ELSE NULL END,
  CASE WHEN b.calf_cm > 0 AND b.calf_cm <= 300 THEN b.calf_cm ELSE NULL END,
  b.created_at,
  b.updated_at
FROM public.body_logs b
ON CONFLICT (user_id, recorded_on) DO NOTHING;

-- ============================================================================
-- Step 5: Migrate user_plan_protocols -> nutrition_targets
-- ============================================================================
INSERT INTO public.nutrition_targets (
  id, user_id, effective_from, rmr_kcal, tdee_kcal,
  train_kcal, train_protein_g, train_carbs_g, train_fat_g,
  rest_kcal, rest_protein_g, rest_carbs_g, rest_fat_g,
  calibration_delta_kcal, reason, created_at, updated_at
)
SELECT
  upp.id,
  upp.user_id,
  upp.effective_from,
  GREATEST(1, COALESCE(NULLIF((upp.config#>>'{nutrition,result,expenditure,rmrKcal}')::numeric, 0), 1895)),
  GREATEST(1, COALESCE(NULLIF((upp.config#>>'{nutrition,result,expenditure,tdeeKcal}')::numeric, 0), GREATEST((upp.config#>>'{dailyTarget,kcal}')::numeric, 2200))),
  GREATEST(1, COALESCE((upp.config#>>'{nutritionStrategy,trainingTarget,kcal}')::numeric, (upp.config#>>'{dailyTarget,kcal}')::numeric)),
  GREATEST(0, COALESCE((upp.config#>>'{nutritionStrategy,trainingTarget,protein}')::numeric, (upp.config#>>'{dailyTarget,protein}')::numeric)),
  GREATEST(0, COALESCE((upp.config#>>'{nutritionStrategy,trainingTarget,carbs}')::numeric, (upp.config#>>'{dailyTarget,carbs}')::numeric)),
  GREATEST(0, COALESCE((upp.config#>>'{nutritionStrategy,trainingTarget,fat}')::numeric, (upp.config#>>'{dailyTarget,fat}')::numeric)),
  GREATEST(1, COALESCE((upp.config#>>'{nutritionStrategy,restTarget,kcal}')::numeric, (upp.config#>>'{dailyTarget,kcal}')::numeric)),
  GREATEST(0, COALESCE((upp.config#>>'{nutritionStrategy,restTarget,protein}')::numeric, (upp.config#>>'{dailyTarget,protein}')::numeric)),
  GREATEST(0, COALESCE((upp.config#>>'{nutritionStrategy,restTarget,carbs}')::numeric, (upp.config#>>'{dailyTarget,carbs}')::numeric)),
  GREATEST(0, COALESCE((upp.config#>>'{nutritionStrategy,restTarget,fat}')::numeric, (upp.config#>>'{dailyTarget,fat}')::numeric)),
  0,
  'legacy_protocol_v' || upp.schema_version::text,
  upp.created_at,
  upp.created_at
FROM public.user_plan_protocols upp
ON CONFLICT (user_id, effective_from) DO NOTHING;

-- ============================================================================
-- Step 6: Migrate planner_templates -> meal_presets
-- ============================================================================
INSERT INTO public.meal_presets (
  id, user_id, slug, source, name, meal_slot, items, created_at, updated_at
)
SELECT
  pt.id,
  pt.user_id,
  NULL,
  'custom',
  pt.name,
  CASE WHEN pt.template_type = 'day' THEN 'day' ELSE 'lunch' END,
  COALESCE(
    CASE
      WHEN pt.template_type = 'day' AND jsonb_typeof(pt.payload->'meals') = 'array' THEN (
        SELECT jsonb_agg(
          jsonb_build_object(
            'meal_slot', COALESCE(m->>'id', 'lunch'),
            'food_id', COALESCE(
              (SELECT f.id::text FROM public.foods f WHERE f.id::text = (f_item->>'foodId') OR f.slug = (f_item->>'foodId') LIMIT 1),
              f_item->>'foodId'
            ),
            'food_name', COALESCE(f_item->'foodSnapshot'->>'name', '未知食物'),
            'weight_g', 100
          )
        )
        FROM jsonb_array_elements(pt.payload->'meals') m,
             jsonb_array_elements(COALESCE(m->'foods', '[]'::jsonb)) f_item
      )
      WHEN jsonb_typeof(pt.payload->'foods') = 'array' THEN (
        SELECT jsonb_agg(
          jsonb_build_object(
            'meal_slot', 'lunch',
            'food_id', COALESCE(
              (SELECT f.id::text FROM public.foods f WHERE f.id::text = (f_item->>'foodId') OR f.slug = (f_item->>'foodId') LIMIT 1),
              f_item->>'foodId'
            ),
            'food_name', COALESCE(f_item->'foodSnapshot'->>'name', '未知食物'),
            'weight_g', 100
          )
        )
        FROM jsonb_array_elements(pt.payload->'foods') f_item
      )
      ELSE '[]'::jsonb
    END,
    '[]'::jsonb
  ),
  pt.created_at,
  pt.updated_at
FROM public.planner_templates pt
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- Step 7: Migrate daily_plans -> daily_logs + daily_log_items (with Snapshots)
-- ============================================================================
INSERT INTO public.daily_logs (
  id, user_id, recorded_on, day_type, day_type_overridden,
  resistance_sets, cardio_min, meal_sections, completed, created_at, updated_at
)
SELECT
  dp.id,
  dp.user_id,
  dp.plan_date AS recorded_on,
  CASE
    WHEN COALESCE(dp.profile->>'workoutType', '') IN ('rest', 'off') THEN 'rest'
    ELSE 'train'
  END AS day_type,
  false,
  0,
  0,
  COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', COALESCE(m->>'id', 'meal'),
          'name', COALESCE(m->>'name', '餐次'),
          'ratio', COALESCE((m->>'ratio')::numeric, 0.25),
          'eating_out_multiplier', false,
          'hidden_oil_15g', false
        )
        ORDER BY m_ord
      )
      FROM jsonb_array_elements(dp.meals) WITH ORDINALITY AS t(m, m_ord)
    ),
    '[]'::jsonb
  ),
  COALESCE(
    (SELECT dc.completed FROM public.daily_checkins dc WHERE dc.user_id = dp.user_id AND dc.plan_date = dp.plan_date),
    false
  ),
  dp.created_at,
  dp.updated_at
FROM public.daily_plans dp
ON CONFLICT (user_id, recorded_on) DO NOTHING;

INSERT INTO public.daily_log_items (
  daily_log_id, user_id, meal_slot, sort_order, food_id,
  is_ad_hoc, legacy_food_ref, food_name_snapshot, food_category_snapshot, weight_basis_snapshot,
  weight_g, locked, min_weight_g, max_weight_g, dine_out_multiplier, hidden_oil_g,
  snapshot_kcal, snapshot_protein_g, snapshot_carbs_g, snapshot_fat_g,
  snapshot_kcal_per_100g, snapshot_protein_g_per_100g, snapshot_carbs_g_per_100g, snapshot_fat_g_per_100g,
  created_at, updated_at
)
SELECT
  dl.id AS daily_log_id,
  dp.user_id,
  COALESCE(NULLIF(m->>'id', ''), 'lunch') AS meal_slot,
  (e_ord - 1)::smallint AS sort_order,
  resolved_food.id AS food_id,
  (resolved_food.id IS NULL) AS is_ad_hoc,
  CASE WHEN resolved_food.id IS NULL THEN (e->>'foodId') ELSE NULL END AS legacy_food_ref,
  COALESCE(NULLIF(btrim(e->'foodSnapshot'->>'name'), ''), '历史已删除食物') AS food_name_snapshot,
  COALESCE(NULLIF(e->'foodSnapshot'->>'category', ''), '其他') AS food_category_snapshot,
  CASE
    WHEN e->'foodSnapshot'->>'weightBasis' IN ('raw', 'cooked', 'ready_to_eat')
      THEN e->'foodSnapshot'->>'weightBasis'
    ELSE 'raw'
  END AS weight_basis_snapshot,
  GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) AS weight_g,
  COALESCE((e->>'locked')::boolean, false) AS locked,
  CASE WHEN (e->>'minGrams')::numeric >= 0 THEN (e->>'minGrams')::numeric ELSE NULL END AS min_weight_g,
  CASE WHEN (e->>'maxGrams')::numeric >= 0 THEN (e->>'maxGrams')::numeric ELSE NULL END AS max_weight_g,
  1.00 AS dine_out_multiplier,
  0 AS hidden_oil_g,
  ROUND(GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) / 100.0 * COALESCE((e->'foodSnapshot'->>'kcalPer100g')::numeric, 0), 4) AS snapshot_kcal,
  ROUND(GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) / 100.0 * COALESCE((e->'foodSnapshot'->>'proteinPer100g')::numeric, 0), 4) AS snapshot_protein_g,
  ROUND(GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) / 100.0 * COALESCE((e->'foodSnapshot'->>'carbsPer100g')::numeric, 0), 4) AS snapshot_carbs_g,
  ROUND(GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) / 100.0 * COALESCE((e->'foodSnapshot'->>'fatPer100g')::numeric, 0), 4) AS snapshot_fat_g,
  LEAST(950, GREATEST(0, ROUND(COALESCE((e->'foodSnapshot'->>'kcalPer100g')::numeric, 0), 2))) AS snapshot_kcal_per_100g,
  LEAST(105, GREATEST(0, ROUND(COALESCE((e->'foodSnapshot'->>'proteinPer100g')::numeric, 0), 2))) AS snapshot_protein_g_per_100g,
  LEAST(105, GREATEST(0, ROUND(COALESCE((e->'foodSnapshot'->>'carbsPer100g')::numeric, 0), 2))) AS snapshot_carbs_g_per_100g,
  LEAST(105, GREATEST(0, ROUND(COALESCE((e->'foodSnapshot'->>'fatPer100g')::numeric, 0), 2))) AS snapshot_fat_g_per_100g,
  dp.created_at,
  dp.updated_at
FROM public.daily_plans dp
JOIN public.daily_logs dl
  ON dl.user_id = dp.user_id AND dl.recorded_on = dp.plan_date
CROSS JOIN LATERAL jsonb_array_elements(dp.meals) WITH ORDINALITY AS m_t(m, m_ord)
CROSS JOIN LATERAL jsonb_array_elements(COALESCE(m->'entries', '[]'::jsonb)) WITH ORDINALITY AS e_t(e, e_ord)
LEFT JOIN LATERAL (
  SELECT f.id
  FROM public.foods f
  WHERE f.id::text = (e->>'foodId') OR f.slug = (e->>'foodId')
  LIMIT 1
) AS resolved_food ON true
WHERE NOT EXISTS (
  SELECT 1 FROM public.daily_log_items existing_item
  WHERE existing_item.daily_log_id = dl.id
);

-- ============================================================================
-- Step 8: Migrate Check-ins That Have No Matching daily_plans Row
-- ============================================================================
WITH orphan_checkins AS (
  SELECT dc.*
  FROM public.daily_checkins dc
  WHERE NOT EXISTS (
    SELECT 1 FROM public.daily_logs dl
    WHERE dl.user_id = dc.user_id AND dl.recorded_on = dc.plan_date
  )
)
INSERT INTO public.daily_logs (
  id, user_id, recorded_on, day_type, day_type_overridden,
  meal_sections, completed, created_at, updated_at
)
SELECT
  oc.id,
  oc.user_id,
  oc.plan_date,
  'train',
  false,
  '[{"id":"breakfast","name":"早餐","ratio":0.25,"eating_out_multiplier":false,"hidden_oil_15g":false},{"id":"lunch","name":"午餐","ratio":0.35,"eating_out_multiplier":false,"hidden_oil_15g":false},{"id":"snack","name":"加餐","ratio":0.10,"eating_out_multiplier":false,"hidden_oil_15g":false},{"id":"dinner","name":"晚餐","ratio":0.30,"eating_out_multiplier":false,"hidden_oil_15g":false}]'::jsonb,
  oc.completed,
  oc.created_at,
  oc.updated_at
FROM orphan_checkins oc
ON CONFLICT (user_id, recorded_on) DO NOTHING;

INSERT INTO public.daily_log_items (
  daily_log_id, user_id, meal_slot, sort_order, food_id,
  is_ad_hoc, legacy_food_ref, food_name_snapshot, food_category_snapshot, weight_basis_snapshot,
  weight_g, locked, dine_out_multiplier, hidden_oil_g,
  snapshot_kcal, snapshot_protein_g, snapshot_carbs_g, snapshot_fat_g,
  snapshot_kcal_per_100g, snapshot_protein_g_per_100g, snapshot_carbs_g_per_100g, snapshot_fat_g_per_100g,
  created_at, updated_at
)
SELECT
  dl.id,
  dc.user_id,
  'lunch',
  0,
  NULL,
  true,
  'checkin-totals-snapshot',
  '历史打卡营养汇总',
  '其他',
  'raw',
  100,
  true,
  1.00,
  0,
  ROUND(GREATEST(0, COALESCE((dc.actual->'totalsSnapshot'->>'kcal')::numeric, 0)), 4),
  ROUND(GREATEST(0, COALESCE((dc.actual->'totalsSnapshot'->>'protein')::numeric, 0)), 4),
  ROUND(GREATEST(0, COALESCE((dc.actual->'totalsSnapshot'->>'carbs')::numeric, 0)), 4),
  ROUND(GREATEST(0, COALESCE((dc.actual->'totalsSnapshot'->>'fat')::numeric, 0)), 4),
  0,
  0,
  0,
  0,
  dc.created_at,
  dc.updated_at
FROM public.daily_checkins dc
JOIN public.daily_logs dl
  ON dl.user_id = dc.user_id AND dl.recorded_on = dc.plan_date
WHERE NOT EXISTS (
    SELECT 1 FROM public.daily_plans dp
    WHERE dp.user_id = dc.user_id AND dp.plan_date = dc.plan_date
  )
  AND dc.actual ? 'totalsSnapshot'
  AND NOT EXISTS (
    SELECT 1 FROM public.daily_log_items existing_item
    WHERE existing_item.daily_log_id = dl.id
  );

-- ============================================================================
-- Step 9: Transactional Parity Verification (Rolls Back Automatically on Any Mismatch)
-- ============================================================================
DO $$
DECLARE
  v_system_active integer;
  v_body_old integer;
  v_body_new integer;
  v_days_old integer;
  v_days_new integer;
  v_mismatch record;
BEGIN
  SELECT count(*) INTO v_system_active
  FROM public.foods
  WHERE source = 'system' AND archived_at IS NULL;

  IF v_system_active < 46 THEN
    RAISE EXCEPTION 'MIGRATION_PARITY_MISMATCH: expected >= 46 active system foods, got %', v_system_active;
  END IF;

  SELECT count(*) INTO v_body_old FROM public.body_logs;
  SELECT count(*) INTO v_body_new FROM public.body_metrics;
  IF v_body_old <> v_body_new THEN
    RAISE EXCEPTION 'MIGRATION_PARITY_MISMATCH: body_logs (%) != body_metrics (%)', v_body_old, v_body_new;
  END IF;

  SELECT count(*) INTO v_days_old FROM (
    SELECT user_id, plan_date FROM public.daily_plans
    UNION
    SELECT user_id, plan_date FROM public.daily_checkins
  ) u;
  SELECT count(*) INTO v_days_new FROM public.daily_logs;
  IF v_days_old <> v_days_new THEN
    RAISE EXCEPTION 'MIGRATION_PARITY_MISMATCH: historical days (%) != daily_logs (%)', v_days_old, v_days_new;
  END IF;

  FOR v_mismatch IN
    WITH legacy_daily AS (
      SELECT
        dp.user_id,
        dp.plan_date AS recorded_on,
        COALESCE(SUM(GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) / 100.0 * COALESCE((e->'foodSnapshot'->>'kcalPer100g')::numeric, 0)), 0) AS kcal,
        COALESCE(SUM(GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) / 100.0 * COALESCE((e->'foodSnapshot'->>'proteinPer100g')::numeric, 0)), 0) AS protein_g,
        COALESCE(SUM(GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) / 100.0 * COALESCE((e->'foodSnapshot'->>'carbsPer100g')::numeric, 0)), 0) AS carbs_g,
        COALESCE(SUM(GREATEST(0, COALESCE((e->>'grams')::numeric, 0)) / 100.0 * COALESCE((e->'foodSnapshot'->>'fatPer100g')::numeric, 0)), 0) AS fat_g
      FROM public.daily_plans dp
      LEFT JOIN LATERAL jsonb_array_elements(dp.meals) m ON true
      LEFT JOIN LATERAL jsonb_array_elements(COALESCE(m->'entries', '[]'::jsonb)) e ON true
      GROUP BY dp.user_id, dp.plan_date
      UNION ALL
      SELECT
        dc.user_id,
        dc.plan_date AS recorded_on,
        GREATEST(0, COALESCE((dc.actual->'totalsSnapshot'->>'kcal')::numeric, 0)) AS kcal,
        GREATEST(0, COALESCE((dc.actual->'totalsSnapshot'->>'protein')::numeric, 0)) AS protein_g,
        GREATEST(0, COALESCE((dc.actual->'totalsSnapshot'->>'carbs')::numeric, 0)) AS carbs_g,
        GREATEST(0, COALESCE((dc.actual->'totalsSnapshot'->>'fat')::numeric, 0)) AS fat_g
      FROM public.daily_checkins dc
      WHERE NOT EXISTS (
        SELECT 1 FROM public.daily_plans dp
        WHERE dp.user_id = dc.user_id AND dp.plan_date = dc.plan_date
      )
    ),
    new_daily AS (
      SELECT
        dl.user_id,
        dl.recorded_on,
        COALESCE(SUM(i.snapshot_kcal), 0) AS kcal,
        COALESCE(SUM(i.snapshot_protein_g), 0) AS protein_g,
        COALESCE(SUM(i.snapshot_carbs_g), 0) AS carbs_g,
        COALESCE(SUM(i.snapshot_fat_g), 0) AS fat_g
      FROM public.daily_logs dl
      LEFT JOIN public.daily_log_items i ON i.daily_log_id = dl.id
      GROUP BY dl.user_id, dl.recorded_on
    )
    SELECT
      l.user_id,
      l.recorded_on,
      l.kcal AS old_kcal, n.kcal AS new_kcal,
      l.protein_g AS old_p, n.protein_g AS new_p,
      l.carbs_g AS old_c, n.carbs_g AS new_c,
      l.fat_g AS old_f, n.fat_g AS new_f
    FROM legacy_daily l
    FULL OUTER JOIN new_daily n
      ON n.user_id = l.user_id AND n.recorded_on = l.recorded_on
    WHERE l.user_id IS NULL OR n.user_id IS NULL
       OR ABS(l.kcal - n.kcal) > 0.05
       OR ABS(l.protein_g - n.protein_g) > 0.05
       OR ABS(l.carbs_g - n.carbs_g) > 0.05
       OR ABS(l.fat_g - n.fat_g) > 0.05
  LOOP
    RAISE EXCEPTION 'MIGRATION_PARITY_MISMATCH on % (%): old=(%,%,%,%) new=(%,%,%,%)',
      v_mismatch.recorded_on, v_mismatch.user_id,
      v_mismatch.old_kcal, v_mismatch.old_p, v_mismatch.old_c, v_mismatch.old_f,
      v_mismatch.new_kcal, v_mismatch.new_p, v_mismatch.new_c, v_mismatch.new_f;
  END LOOP;
END $$;
