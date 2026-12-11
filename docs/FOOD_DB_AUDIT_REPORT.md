# 食物库全量审计报告（中国买菜 + 净生重标准）

- 生成时间：`2026-12-11T03:42:29.034Z`
- 审计数据源：只读备份快照（foods-backup-20261211-113457.json） + 中国生重核心基准库（`GLOBAL_CORE_FOODS`）+ 《中国食物成分表（第6版）》（`public/data/china-food-composition.json`）
- 审计准则：Atwater 能量守恒（含 GB 28050 千焦 4.184 误填检测）、生重/熟重/开袋即食基准校验、《中国食物成分表（第6版）》11 组本土生鲜区间校对、重复项与历史 `foodId` 引用安全检查。

## 1. 审计总览统计

| 数据分层 | 食物总数 | `PASS` | `AUTO_FIX` | `MANUAL_REVIEW` | 重复分组数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 全局生重核心库 (`GLOBAL_CORE_FOODS`) | 46 | 46 | 0 | 0 | 0 |
| 个人食物库 + 个人覆盖 (`foods` 84 + `food_overrides` 1) | 85 | 26 | 10 | 49 | 19 |
| 《中国食物成分表（第6版）》全表 (`china-food-composition.json`) | 1677 | 1519 | 22 | 136 | — |

## 2. 个人食物库与个人覆盖异常明细

共检出 **59** 条异常记录（其中 `AUTO_FIX` 10 条，`MANUAL_REVIEW` 49 条）。**注：本报告为只读审计输出，不会未经确认直接覆写线上个人库；请在前端「食物库体检」抽屉中逐条或批量确认处理。**

| 来源 | 食物名称 | 当前 P/C/F/kcal (基准) | 判定 | 检出问题类型 | 建议中国生重标准修正值 |
| --- | --- | --- | --- | --- | --- |
| 个人 | 蛋白粉(紫光优健四重乳清PRO) | P 74 / C 13.7 / F 4.3 / 389.5 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 燕麦片 （宜客） | P 12.4 / C 57 / F 11.9 / 384.7 kcal (raw) | `MANUAL_REVIEW` | `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准 | 中国纯燕麦片生重基准为 365~380 kcal / P 12~15g / C 60~67g / F 6.5~7.5g；当前为 384.7 kcal / P 12.4g / C 57g / F 11.9g。 |
| 个人 | 卤牛腱 | P 28.09 / C 5.14 / F 7.37 / 199.3 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“牛腱”，当前在历史计划中被引用 32 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 芦笋 | P 2.2 / C 1.78 / F 0.12 / 20 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“芦笋”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 白米 | P 4.83 / C 77.89 / F 0.8 / 338.1 kcal (raw) [已归档] | `MANUAL_REVIEW` | `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 对齐中国粳米生重基准：大米/粳米（生）（346 kcal \| P 7.7 / C 77.4 / F 0.6，raw） |
| 个人 | 炒鸡蛋 | P 11.09 / C 2.2 / F 12.21 / 163.1 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“鸡蛋”，当前在历史计划中被引用 4 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 金味营养原味麦片（干品，标签参考） | P 5 / C 78 / F 11.2 / 443.59 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 九阳纯豆浆粉（干粉） | P 40 / C 12 / F 24.4 / 427.6 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 无糖可可粉（USDA参考） | P 19.6 / C 20.9 / F 13.7 / 228 kcal (none) | `MANUAL_REVIEW` | `MACRO_CALORIE_MISMATCH` 宏量与热量失配<br/>`MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 炒包菜 | P 1.8 / C 4.7 / F 2.4 / 47.6 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“包菜”，当前在历史计划中被引用 25 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 炖南瓜 | P 1.1 / C 5.6 / F 0.1 / 27.7 kcal (cooked) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 贝贝南瓜生净肉约 85~95 kcal（C 19~21g），而普通中国水南瓜仅 22~26 kcal（C ~5.3g）；笼统叫“南瓜”极易造成 4 倍碳水误差。；规范化食材键为“南瓜”，当前在历史计划中被引用 1 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 西冷牛排（国产M5 富贵大牛排）（不吃油边） | P 13.7 / C 0 / F 6.5 / 113.3 kcal (cooked) | `MANUAL_REVIEW` | `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 13.7g / 碳水 0g，请核对配料表是否含保水剂、淀粉或卡拉胶。 |
| 个人 | 菠菜（水煮沥水，无盐）（USDA） | P 2.97 / C 1.35 / F 0.26 / 23 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“菠菜”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 西兰花（生）（USDA） | P 2.82 / C 4.04 / F 0.37 / 34 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“西兰花”，当前在历史计划中被引用 3 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 虾仁（熟）（USDA） | P 24 / C 0.2 / F 0.28 / 99 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“虾仁”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 包菜（水煮沥水，无盐）（USDA） | P 1.27 / C 3.61 / F 0.06 / 23 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“包菜”，当前在历史计划中被引用 2 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 长粒白米（生/干）（USDA） | P 7.13 / C 78.7 / F 0.66 / 365 kcal (raw) | `MANUAL_REVIEW` | `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 对齐中国粳米生重基准：大米/粳米（生）（346 kcal \| P 7.7 / C 77.4 / F 0.6，raw） |
| 个人 | 白蘑菇（水煮沥水，无盐）（USDA） | P 2.17 / C 3.09 / F 0.47 / 28 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“白蘑菇”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 西兰花（水煮沥水，无盐）（USDA） | P 2.38 / C 3.88 / F 0.41 / 35 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“西兰花”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 原味全脂酸奶（USDA） | P 3.47 / C 4.66 / F 3.25 / 61 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 鸡蛋（去壳全蛋，水煮全熟）（USDA） | P 12.6 / C 1.12 / F 10.6 / 155 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“鸡蛋”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 绿豆（水煮，无盐，非绿豆汤）（USDA） | P 7.02 / C 11.6 / F 0.38 / 105 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“绿豆”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 胡萝卜（水煮沥水，无盐）（USDA） | P 0.76 / C 5.22 / F 0.18 / 35 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“胡萝卜”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 包菜（生）（USDA） | P 1.28 / C 3.3 / F 0.1 / 25 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“包菜”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 牛肉末（90%瘦肉10%脂肪，生）（USDA） | P 20 / C 0 / F 10 / 176 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“牛肉末”，当前在历史计划中被引用 1 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 鸡蛋（去壳全蛋，生）（USDA） | P 12.6 / C 0.72 / F 9.51 / 143 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“鸡蛋”，当前在历史计划中被引用 5 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 南瓜（生）（USDA） | P 1 / C 6 / F 0.1 / 26 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 贝贝南瓜生净肉约 85~95 kcal（C 19~21g），而普通中国水南瓜仅 22~26 kcal（C ~5.3g）；笼统叫“南瓜”极易造成 4 倍碳水误差。；规范化食材键为“南瓜”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 硬豆腐（硫酸钙凝固，未烹调）（USDA） | P 17.3 / C 0.48 / F 8.72 / 144 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 个人 | 芦笋（水煮沥水）（USDA） | P 2.4 / C 2.11 / F 0.22 / 22 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“芦笋”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 虾仁（生）（USDA） | P 20.1 / C 0 / F 0.51 / 85 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“虾仁”，当前在历史计划中被引用 4 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 脱脂牛奶（未强化维生素）（USDA） | P 3.37 / C 4.86 / F 0.18 / 35 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 芦笋（生）（USDA） | P 2.2 / C 1.78 / F 0.12 / 20 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“芦笋”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 土豆（生，含皮）（USDA） | P 2.05 / C 15.4 / F 0.09 / 77 kcal (raw) | `MANUAL_REVIEW` | `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 对齐中国去皮生土豆基准：土豆（去皮生）（81 kcal \| P 2.6 / C 17.2 / F 0.2，raw） |
| 个人 | 菠菜（生）（USDA） | P 2.86 / C 1.43 / F 0.39 / 23 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“菠菜”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 原味燕麦片（干，未强化）（USDA） | P 13.2 / C 57.6 / F 6.52 / 379 kcal (raw) | `MANUAL_REVIEW` | `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准 | 中国纯燕麦片生重基准为 365~380 kcal / P 12~15g / C 60~67g / F 6.5~7.5g；当前为 379 kcal / P 13.2g / C 57.6g / F 6.52g。 |
| 个人 | 去皮去骨鸡胸肉（生）（USDA） | P 22.5 / C 0 / F 2.62 / 120 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“鸡胸肉”，当前在历史计划中被引用 12 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 胡萝卜（生）（USDA） | P 0.93 / C 6.78 / F 0.24 / 41 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“胡萝卜”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 全脂牛奶（3.25%脂肪，未强化维生素）（USDA） | P 3.15 / C 4.78 / F 3.27 / 61 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 绿豆（生/干，非豆芽）（USDA） | P 23.9 / C 46.3 / F 1.15 / 347 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“绿豆”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 鸡腿肉（去皮肉，生）（USDA） | P 19.7 / C 0 / F 4.12 / 121 kcal (raw) | `MANUAL_REVIEW` | `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 对齐去皮去骨鸡腿肉生重基准：去皮去骨鸡腿肉（生净肉）（134 kcal \| P 19.5 / C 0 / F 6.2，raw） |
| 个人 | 大西洋养殖三文鱼（生）（USDA） | P 20.4 / C 0 / F 13.4 / 208 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“三文鱼”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 鸡腿肉（去皮肉，炖熟）（USDA） | P 25 / C 0 / F 9.79 / 195 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“鸡腿肉”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 红薯（水煮去皮）（USDA） | P 1.37 / C 15.2 / F 0.14 / 76 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“红薯”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 甜玉米粒（水煮沥水，无盐）（USDA） | P 3.41 / C 18.6 / F 1.5 / 96 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“甜玉米粒”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 南瓜（水煮沥水，无盐）（USDA） | P 0.72 / C 3.8 / F 0.07 / 20 kcal (cooked) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 贝贝南瓜生净肉约 85~95 kcal（C 19~21g），而普通中国水南瓜仅 22~26 kcal（C ~5.3g）；笼统叫“南瓜”极易造成 4 倍碳水误差。；规范化食材键为“南瓜”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 白蘑菇（生）（USDA） | P 3.09 / C 2.26 / F 0.34 / 22 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“白蘑菇”，当前在历史计划中被引用 3 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 牛肉末（90%瘦肉10%脂肪，平底锅煎熟）（USDA） | P 28.4 / C 0 / F 12 / 230 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“牛肉末”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 甜玉米粒（生，黄色）（USDA） | P 3.27 / C 16.7 / F 1.35 / 86 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“甜玉米粒”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 大西洋养殖三文鱼（干热烹调熟）（USDA） | P 22.1 / C 0 / F 12.4 / 206 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“三文鱼”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 土豆（带皮水煮后取薯肉，无盐）（USDA） | P 1.87 / C 18.3 / F 0.1 / 87 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“土豆”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 红薯（生）（USDA） | P 1.57 / C 17.1 / F 0.05 / 86 kcal (raw) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“红薯”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 鸡胸肉（去皮肉，炖熟）（USDA） | P 29 / C 0 / F 3.03 / 151 kcal (cooked) | `MANUAL_REVIEW` | `DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 规范化食材键为“鸡胸肉”，当前在历史计划中被引用 0 次；合并时将自动迁移历史 foodId 引用，不会丢失历史账单。 |
| 个人 | 陆家桥 咸蛋黄豆沙月饼 | P 6.5 / C 53.3 / F 22.4 / 441 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 青尖椒 | P 1.4 / C 5.8 / F 0.3 / 31.5 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「生重净肉」 |
| 个人 | 盐水牛腱 | P 33 / C 0 / F 6 / 186 kcal (none) | `MANUAL_REVIEW` | `DEHYDRATED_COOKED_MEAT_IN_RAW` 肉类误用脱水熟重<br/>`MISSING_WEIGHT_BASIS` 缺失生熟/即食基准<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 切换为中国净生重标准：牛腱子（生瘦肉）（116 kcal \| P 21.5 / C 0 / F 3.3，raw） |
| 个人 | MM酸面团半法棍 | P 9 / C 50 / F 1.5 / 249.5 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「开袋即食」 |
| 个人 | 解冻鲜虾仁 | P 17 / C 0 / F 0.9 / 76.1 kcal (none) | `MANUAL_REVIEW` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准<br/>`SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 补全称重基准为「生重净肉」 |
| 个人 | 新鲜姬松茸 | P 4 / C 6.9 / F 0.4 / 47.2 kcal (none) | `AUTO_FIX` | `MISSING_WEIGHT_BASIS` 缺失生熟/即食基准 | 补全称重基准为「生重净肉」 |
| 个人覆盖 | 鸡胸肉 | P 31.02 / C 0 / F 3.57 / 165 kcal (cooked) | `MANUAL_REVIEW` | `DEHYDRATED_COOKED_MEAT_IN_RAW` 肉类误用脱水熟重<br/>`CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准<br/>`DUPLICATE_OR_SYNONYM_FOOD` 同名或近义重复 | 切换为中国净生重标准：鲜切鸡胸肉（生净肉）（116 kcal \| P 23.5 / C 0.6 / F 2.2，raw） |

## 3. 全局生重核心库异常明细

全局生重核心基准库全部 **46** 条食物 100% 通过校验（`PASS`）。

## 4. 同名 / 近义重复项与历史引用安全分析

| 规范化食材键 | 建议保留条目 | 组内全部条目（含来源、生熟基准、历史 `daily_plans` 引用次数） |
| --- | --- | --- |
| `土豆` | 土豆（去皮生） | 土豆（去皮生） [全局, raw, 81 kcal, 引用 0 次]<br/>土豆（生，含皮）（USDA） [个人, raw, 77 kcal, 引用 0 次]<br/>土豆（带皮水煮后取薯肉，无盐）（USDA） [个人, cooked, 87 kcal, 引用 0 次] |
| `甜玉米粒` | 甜玉米粒（生净粒） | 甜玉米粒（生净粒） [全局, raw, 93 kcal, 引用 0 次]<br/>甜玉米粒（生，黄色）（USDA） [个人, raw, 86 kcal, 引用 0 次]<br/>甜玉米粒（水煮沥水，无盐）（USDA） [个人, cooked, 96 kcal, 引用 0 次] |
| `鸡胸肉` | 鲜切鸡胸肉（生净肉） | 鲜切鸡胸肉（生净肉） [全局, raw, 116 kcal, 引用 0 次]<br/>鸡胸肉 [个人覆盖, cooked, 165 kcal, 引用 49 次]<br/>去皮去骨鸡胸肉（生）（USDA） [个人, raw, 120 kcal, 引用 12 次]<br/>鸡胸肉（去皮肉，炖熟）（USDA） [个人, cooked, 151 kcal, 引用 0 次] |
| `鸡腿肉` | 去皮去骨鸡腿肉（生净肉） | 去皮去骨鸡腿肉（生净肉） [全局, raw, 134 kcal, 引用 0 次]<br/>鸡腿肉（去皮肉，生）（USDA） [个人, raw, 121 kcal, 引用 6 次]<br/>鸡腿肉（去皮肉，炖熟）（USDA） [个人, cooked, 195 kcal, 引用 0 次] |
| `三文鱼` | 三文鱼（生） | 三文鱼（生） [全局, raw, 184 kcal, 引用 0 次]<br/>大西洋养殖三文鱼（生）（USDA） [个人, raw, 208 kcal, 引用 0 次]<br/>大西洋养殖三文鱼（干热烹调熟）（USDA） [个人, cooked, 206 kcal, 引用 0 次] |
| `鸡蛋` | 鸡蛋（去壳生全蛋液） | 鸡蛋（去壳生全蛋液） [全局, raw, 141 kcal, 引用 0 次]<br/>鸡蛋（去壳全蛋，生）（USDA） [个人, raw, 143 kcal, 引用 5 次]<br/>炒鸡蛋 [个人, cooked, 163.1 kcal, 引用 4 次]<br/>鸡蛋（去壳全蛋，水煮全熟）（USDA） [个人, cooked, 155 kcal, 引用 0 次] |
| `西兰花` | 西兰花（生） | 西兰花（生） [全局, raw, 35 kcal, 引用 0 次]<br/>西兰花（生）（USDA） [个人, raw, 34 kcal, 引用 3 次]<br/>西兰花（水煮沥水，无盐）（USDA） [个人, cooked, 35 kcal, 引用 0 次] |
| `菠菜` | 菠菜（生） | 菠菜（生） [全局, raw, 24 kcal, 引用 0 次]<br/>菠菜（生）（USDA） [个人, raw, 23 kcal, 引用 0 次]<br/>菠菜（水煮沥水，无盐）（USDA） [个人, cooked, 23 kcal, 引用 0 次] |
| `芦笋` | 芦笋（生） | 芦笋（生） [全局, raw, 20 kcal, 引用 0 次]<br/>芦笋 [个人, raw, 20 kcal, 引用 0 次]<br/>芦笋（生）（USDA） [个人, raw, 20 kcal, 引用 0 次]<br/>芦笋（水煮沥水）（USDA） [个人, cooked, 22 kcal, 引用 0 次] |
| `胡萝卜` | 胡萝卜（生） | 胡萝卜（生） [全局, raw, 37 kcal, 引用 0 次]<br/>胡萝卜（生）（USDA） [个人, raw, 41 kcal, 引用 0 次]<br/>胡萝卜（水煮沥水，无盐）（USDA） [个人, cooked, 35 kcal, 引用 0 次] |
| `牛腱` | 卤牛腱 | 卤牛腱 [个人, cooked, 199.3 kcal, 引用 32 次]<br/>盐水牛腱 [个人, none, 186 kcal, 引用 2 次] |
| `大米` | 长粒白米（生/干）（USDA） | 长粒白米（生/干）（USDA） [个人, raw, 365 kcal, 引用 0 次]<br/>白米 [个人, raw, 338.1 kcal, 引用 3 次, 已归档] |
| `包菜` | 炒包菜 | 炒包菜 [个人, cooked, 47.6 kcal, 引用 25 次]<br/>包菜（生）（USDA） [个人, raw, 25 kcal, 引用 0 次]<br/>包菜（水煮沥水，无盐）（USDA） [个人, cooked, 23 kcal, 引用 2 次] |
| `南瓜` | 南瓜（生）（USDA） | 南瓜（生）（USDA） [个人, raw, 26 kcal, 引用 0 次]<br/>炖南瓜 [个人, cooked, 27.7 kcal, 引用 1 次]<br/>南瓜（水煮沥水，无盐）（USDA） [个人, cooked, 20 kcal, 引用 0 次] |
| `虾仁` | 虾仁（生）（USDA） | 虾仁（生）（USDA） [个人, raw, 85 kcal, 引用 4 次]<br/>解冻鲜虾仁 [个人, none, 76.1 kcal, 引用 3 次]<br/>虾仁（熟）（USDA） [个人, cooked, 99 kcal, 引用 0 次] |
| `白蘑菇` | 白蘑菇（生）（USDA） | 白蘑菇（生）（USDA） [个人, raw, 22 kcal, 引用 3 次]<br/>白蘑菇（水煮沥水，无盐）（USDA） [个人, cooked, 28 kcal, 引用 0 次] |
| `绿豆` | 绿豆（生/干，非豆芽）（USDA） | 绿豆（生/干，非豆芽）（USDA） [个人, raw, 347 kcal, 引用 0 次]<br/>绿豆（水煮，无盐，非绿豆汤）（USDA） [个人, cooked, 105 kcal, 引用 0 次] |
| `牛肉末` | 牛肉末（90%瘦肉10%脂肪，生）（USDA） | 牛肉末（90%瘦肉10%脂肪，生）（USDA） [个人, raw, 176 kcal, 引用 1 次]<br/>牛肉末（90%瘦肉10%脂肪，平底锅煎熟）（USDA） [个人, cooked, 230 kcal, 引用 0 次] |
| `红薯` | 红薯（生）（USDA） | 红薯（生）（USDA） [个人, raw, 86 kcal, 引用 0 次]<br/>红薯（水煮去皮）（USDA） [个人, cooked, 76 kcal, 引用 0 次] |

## 5. 《中国食物成分表（第6版）》1,677 条底层参考数据质量摘要

- 总记录数：1677 条，其中直接通过 **1519** 条，存在字段缺失/失配/命名歧义等告警 **158** 条（原数据文件 `public/data/china-food-composition.json` 按既有口径保持原样只读引用，不在前端默认推荐清单中直接暴露残缺行）。

| 问题类型 | 检出条数 | 说明 |
| --- | ---: | --- |
| `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 46 | 成分表原始字段缺失（如“—”）或混合菜/半成品 |
| `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 42 | 成分表原始字段缺失（如“—”）或混合菜/半成品 |
| `MACRO_CALORIE_MISMATCH` 宏量与热量失配 | 37 | 成分表原始字段缺失（如“—”）或混合菜/半成品 |
| `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准 | 19 | 成分表原始字段缺失（如“—”）或混合菜/半成品 |
| `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 10 | 成分表原始字段缺失（如“—”）或混合菜/半成品 |
| `WEIGHT_BASIS_NAME_CONFLICT` 名称与生熟标注冲突 | 3 | 成分表原始字段缺失（如“—”）或混合菜/半成品 |
| `DEHYDRATED_COOKED_MEAT_IN_RAW` 肉类误用脱水熟重 | 2 | 成分表原始字段缺失（如“—”）或混合菜/半成品 |
| `COOKED_DATA_IN_RAW_STAPLE` 主食误用熟重 | 2 | 成分表原始字段缺失（如“—”）或混合菜/半成品 |

### 成分表参考库中重点关注的异常条目（前 30 条）

| 来源 | 食物名称 | 当前 P/C/F/kcal (基准) | 判定 | 检出问题类型 | 建议中国生重标准修正值 |
| --- | --- | --- | --- | --- | --- |
| 全局 | 白脱（食品工业）［牛油、黄油］ | P 0 / C 0 / F 82.7 / 744 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 蜂胶液 | P 0.2 / C 0 / F 0 / 0 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 蜂王浆 | P 14.6 / C 0 / F 0 / 0 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 豆腐花［豆腐粉］ | P 10 / C 84.3 / F 2.6 / 401 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 全局 | 豆腐（代表值） | P 6.6 / C 3.4 / F 5.3 / 84 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 全局 | 豆腐（内酯） | P 5 / C 2.9 / F 1.9 / 50 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 全局 | 豆腐（南豆腐） | P 5.7 / C 3.9 / F 5.8 / 87 kcal (raw) | `AUTO_FIX` | `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准 | 对齐南豆腐生重基准：南豆腐/嫩豆腐（生）（59 kcal \| P 6 / C 2.5 / F 2.8，raw） |
| 全局 | 豆腐丝 | P 21.5 / C 5.1 / F 10.5 / 203 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 全局 | 豆腐丝（干） | P 57.7 / C 3.7 / F 22.8 / 451 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 全局 | 豆腐丝（油） | P 24.2 / C 12.3 / F 17.1 / 304 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 全局 | 豆腐卷 | P 17.9 / C 6.2 / F 11.6 / 203 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 全局 | 豆腐皮 | P 51.6 / C 12.5 / F 23 / 447 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 北豆腐 98~116 kcal、南豆腐 57~62 kcal、内酯豆腐 ~50 kcal，USDA 硬豆腐则高达 144 kcal；请选用对应中式豆制品条目。 |
| 全局 | 胡麻油 | P 0 / C 0 / F 100 / 900 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 混合油（菜+棕） | P 0 / C 0.1 / F 99.9 / 900 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 辣椒油 | P 0 / C 0 / F 100 / 900 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 麻子籽 | P 0 / C 0 / F 0 / 0 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 棕榈油 | P 0 / C 0 / F 100 / 900 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 冬果梨（罐头） | P 0.3 / C 11.4 / F 0 / 56 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 白金瓜 | P 0.4 / C 5.7 / F 0 / 25 kcal (raw) | `MANUAL_REVIEW` | `INVALID_OR_MISSING_FIELD` 字段残缺或越界 | 热量或宏量字段包含无效值或负数，无法安全参与配餐计算。 |
| 全局 | 牛肉（前腱） | P 20.3 / C 5.1 / F 1.3 / 113 kcal (raw) | `MANUAL_REVIEW` | `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 20.3g / 碳水 5.1g，请核对配料表是否含保水剂、淀粉或卡拉胶。 |
| 全局 | 牛肉（背部肉）［上脑］ | P 17.4 / C 3 / F 12.4 / 193 kcal (raw) | `MANUAL_REVIEW` | `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 17.4g / 碳水 3g，请核对配料表是否含保水剂、淀粉或卡拉胶。 |
| 全局 | 牛肉（肩部肉）［肩肉］ | P 14.1 / C 0 / F 31.7 / 342 kcal (raw) | `MANUAL_REVIEW` | `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 14.1g / 碳水 0g，请核对配料表是否含保水剂、淀粉或卡拉胶。 |
| 全局 | 牛肉（胸部肉）［牛胸］ | P 16.6 / C 0 / F 28.8 / 326 kcal (raw) | `MANUAL_REVIEW` | `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 16.6g / 碳水 0g，请核对配料表是否含保水剂、淀粉或卡拉胶。 |
| 全局 | 牛肉（腹部肉）［牛腩］ | P 17.1 / C 0 / F 29.3 / 332 kcal (raw) | `MANUAL_REVIEW` | `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 17.1g / 碳水 0g，请核对配料表是否含保水剂、淀粉或卡拉胶。 |
| 全局 | 牦牛肉 | P 23.1 / C 3.4 / F 1.4 / 119 kcal (raw) | `MANUAL_REVIEW` | `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 23.1g / 碳水 3.4g，请核对配料表是否含保水剂、淀粉或卡拉胶。 |
| 全局 | 牛百叶（黑） | P 13.2 / C 0 / F 1.9 / 70 kcal (raw) | `AUTO_FIX` | `CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准 | 对齐千张/百叶生重基准：千张/百叶（生）（252 kcal \| P 24.5 / C 5.5 / F 14.7，raw） |
| 全局 | 煨牛肉（罐头） | P 16.7 / C 0.1 / F 11 / 166 kcal (raw) | `MANUAL_REVIEW` | `SUSPECTED_WATER_INJECTED_MEAT` 疑似保水调理腌制肉 | 纯瘦生牛肉/生虾仁蛋白应 >= 19.5g 且碳水 <= 1g；当前蛋白 16.7g / 碳水 0.1g，请核对配料表是否含保水剂、淀粉或卡拉胶。 |
| 全局 | 牛腱子（香叶） | P 35.6 / C 3.2 / F 5.5 / 205 kcal (raw) | `AUTO_FIX` | `DEHYDRATED_COOKED_MEAT_IN_RAW` 肉类误用脱水熟重<br/>`CN_BENCHMARK_DEVIATION` 偏离中国第6版生重基准 | 切换为中国净生重标准：牛腱子（生瘦肉）（116 kcal \| P 21.5 / C 0 / F 3.3，raw） |
| 全局 | 猪肉（代表值，fat30g） | P 15.1 / C 0 / F 30.1 / 331 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 中国猪里脊约 144 kcal（F 7g），普通肥瘦猪肉均值高达 395 kcal（F 37g），请明确具体部位。 |
| 全局 | 猪肉（后臀尖） | P 14.6 / C 0 / F 30.8 / 336 kcal (raw) | `MANUAL_REVIEW` | `AMBIGUOUS_VARIETY_OR_CUT` 品种/部位歧义 | 中国猪里脊约 144 kcal（F 7g），普通肥瘦猪肉均值高达 395 kcal（F 37g），请明确具体部位。 |
