# 数据库架构设计说明（5 域正交模型）

本文档记录 `fitness-nutrition` 数据存储层重构后的目标架构，涵盖 **5 域正交模型**（7 张核心表）、**物理单位命名规范**、**数据库与客户端双端边界校验**、**复合索引与防 N+1 查询模式**、**可回滚版本化迁移**及 **SHA-256 备份恢复规范**。

---

## 1. 核心架构原则

1. **命名与物理单位铁律**：
   - 所有持久化字段统一使用 `snake_case`，通过仓储映射层 [mappers.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/repositories/mappers.ts) 转换为领域层所需的 `camelCase`。
   - 所有数值字段必须携带明确物理单位后缀：`_kcal`、`_g`、`_kg`、`_cm`、`_pct`、`_min`。
   - 自然日历日统一命名为 `recorded_on`（`date` / `YYYY-MM-DD`），生效日期命名为 `effective_from`；系统时间戳统一使用 UTC `timestamptz` 类型的 `created_at` / `updated_at`。
2. **禁止存储易失步派生列**：
   - 数据库**不存储**“7日均重”“14日均重”“当日剩余热量”“目标与实际差值”等衍生计算结果；统一由 `src/domain/` 中的纯函数在读取后实时计算，消除缓存漂移。
3. **历史账单不可变性（Immutable Snapshots）**：
   - `daily_log_items` 在写入瞬间强制落盘 `snapshot_kcal`、`snapshot_protein_g`、`snapshot_carbs_g`、`snapshot_fat_g`（以及对应的 `snapshot_*_per_100g` 与 `food_name_snapshot`）。
   - 日后修改或合并食物库条目时，历史打卡明细中的营养总额与快照值保持 **100% 不变**。
4. **外键 `RESTRICT` 与软归档**：
   - `daily_log_items.food_id` 引用 `foods(id)` 采用 `ON DELETE RESTRICT`，防止误删已入账食物。
   - 删除食物统一走 `archived_at` 软归档（RPC `archive_food_v1`），历史记录仍可通过外键或快照正常读取。
5. **纯在线安全访问与事务一致性**：
   - 全部 7 张核心表启用 RLS，使用 `(select auth.uid()) = user_id` 做行级隔离，客户端读写统一通过 [src/db/repositories/](file:///d:/Personal/健身/fitness-nutrition/src/db/repositories/index.ts) 参数化 API 或 `SECURITY INVOKER` + `SET search_path TO ''` 的原子 RPC 执行，严禁 SQL 字符串拼接。

---

## 2. 实体关系图（ER Diagram）

```mermaid
erDiagram
    AUTH_USERS ||--|| USER_PROFILES : "1:1 (CASCADE)"
    AUTH_USERS ||--o{ BODY_METRICS : "1:N (CASCADE)"
    AUTH_USERS ||--o{ NUTRITION_TARGETS : "1:N (CASCADE)"
    AUTH_USERS ||--o{ FOODS : "custom foods (CASCADE)"
    AUTH_USERS ||--o{ MEAL_PRESETS : "custom presets (CASCADE)"
    AUTH_USERS ||--o{ DAILY_LOGS : "1:N (CASCADE)"
    AUTH_USERS ||--o{ DAILY_LOG_ITEMS : "1:N (CASCADE)"
    DAILY_LOGS ||--o{ DAILY_LOG_ITEMS : "1:N (CASCADE)"
    FOODS ||--o{ DAILY_LOG_ITEMS : "1:N (RESTRICT)"

    USER_PROFILES {
        uuid user_id PK
        date birth_date
        numeric height_cm
        text sex
        numeric bia_offset_pct
        smallint cycle_days
        smallint train_days_per_cycle
        date cycle_anchor_on
        text[] cycle_pattern
        integer calibration_delta_kcal
        numeric baseline_weight_kg
        numeric baseline_bf_pct
        timestamptz created_at
        timestamptz updated_at
    }

    BODY_METRICS {
        uuid id PK
        uuid user_id FK
        date recorded_on
        numeric fasted_weight_kg
        numeric inbody_bf_pct
        boolean morning_weight_confirmed
        numeric waist_cm
        numeric chest_cm
        timestamptz created_at
        timestamptz updated_at
    }

    NUTRITION_TARGETS {
        uuid id PK
        uuid user_id FK
        date effective_from
        numeric rmr_kcal
        numeric tdee_kcal
        numeric train_kcal
        numeric train_protein_g
        numeric train_carbs_g
        numeric train_fat_g
        numeric rest_kcal
        numeric rest_protein_g
        numeric rest_carbs_g
        numeric rest_fat_g
        timestamptz created_at
        timestamptz updated_at
    }

    FOODS {
        uuid id PK
        uuid user_id FK
        text slug
        text source
        text name
        text category
        text weight_basis
        numeric kcal_per_100g
        numeric protein_g_per_100g
        numeric carbs_g_per_100g
        numeric fat_g_per_100g
        timestamptz archived_at
        timestamptz created_at
        timestamptz updated_at
    }

    MEAL_PRESETS {
        uuid id PK
        uuid user_id FK
        text slug
        text source
        text name
        text meal_slot
        jsonb items
        timestamptz archived_at
        timestamptz created_at
        timestamptz updated_at
    }

    DAILY_LOGS {
        uuid id PK
        uuid user_id FK
        date recorded_on
        text day_type
        boolean day_type_overridden
        smallint resistance_sets
        smallint cardio_min
        jsonb meal_sections
        boolean completed
        timestamptz created_at
        timestamptz updated_at
    }

    DAILY_LOG_ITEMS {
        uuid id PK
        uuid daily_log_id FK
        uuid user_id FK
        uuid food_id FK
        text meal_slot
        smallint sort_order
        numeric weight_g
        numeric dine_out_multiplier
        numeric hidden_oil_g
        numeric snapshot_kcal
        numeric snapshot_protein_g
        numeric snapshot_carbs_g
        numeric snapshot_fat_g
        timestamptz created_at
        timestamptz updated_at
    }
```

---

## 3. 5 域表结构与边界约束字典

所有表与列在数据库层均配有 `CHECK` / `UNIQUE` / `FOREIGN KEY` 硬约束，同时在写入入口层 [src/db/validators/index.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/validators/index.ts) 提供等价的 Zod 运行时校验（拒绝 `NaN`、`Infinity`、负数及千焦误填极值）。

### 域 1：`user_profiles`（个人生理参数、微循环与界面偏好）

| 字段 | 类型 | 约束 / 边界 | 说明 |
| :--- | :--- | :--- | :--- |
| `user_id` | `uuid` | PK, `REFERENCES auth.users(id) ON DELETE CASCADE` | 所属用户 |
| `birth_date` | `date` | NOT NULL | 出生日期 |
| `height_cm` | `numeric(5,2)` | `100 ~ 250` | 身高（厘米） |
| `sex` | `text` | `'male' \| 'female'` | 生理性别 |
| `bia_offset_pct` | `numeric(4,2)` | `-10 ~ 10` | BIA 体脂秤修正偏移（%） |
| `cycle_days` | `smallint` | `1 ~ 28`，默认 `8` | 微循环总天数 |
| `train_days_per_cycle` | `smallint` | `0 ~ cycle_days`，默认 `5` | 每周期训练天数 |
| `activity_baseline` | `text` | `'sedentary' \| 'light' \| 'moderate'` | 日常基线活动水平 |
| `cycle_anchor_on` | `date` | NOT NULL | 微循环起始锚点日期 |
| `cycle_pattern` | `text[]` | 长度等于 `cycle_days`，元素为 `'train' \| 'rest'` | 周期排班数组 |
| `train_resistance_sets` / `train_incline_pct` / `train_speed_kmh` / `train_cardio_min` | `smallint` / `numeric` | `sets 0..100`, `incline 0..45`, `speed 0..25`, `min 0..300` | 训练日抗阻与有氧参数 |
| `rest_incline_pct` / `rest_speed_kmh` / `rest_cardio_min` | `numeric` / `smallint` | 同上 | 休息日坡度/速度/时长参数 |
| `calibration_delta_kcal` | `integer` | `-1500 ~ 1500` | 14 天动态代谢校准修正量 |
| `baseline_weight_kg` / `baseline_bf_pct` | `numeric` | 体重 `25 ~ 300 kg`；体脂 `3 ~ 65%` | 初始档案基准体重/体脂率 |
| `locale`, `time_zone`, `unit_system`, `energy_unit`, `theme`, `heatmap_palette`, `dismissed_audit_food_ids` | 多字段 | 见表 DDL 枚举约束 | 本地化、显示与审计忽略列表 |

### 域 2：`body_metrics`（每日晨起体测记录）

| 字段 | 类型 | 约束 / 边界 | 说明 |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | PK, `gen_random_uuid()` | 记录主键 |
| `user_id` | `uuid` | `REFERENCES auth.users(id) ON DELETE CASCADE` | 所属用户 |
| `recorded_on` | `date` | `UNIQUE(user_id, recorded_on)` | 自然日历日；天然支持同日幂等 `UPSERT` |
| `fasted_weight_kg` | `numeric(5,2)` | `NULL` 或 `25 ~ 300` | 晨起空腹体重（kg） |
| `inbody_bf_pct` | `numeric(4,2)` | `NULL` 或 `3 ~ 65` | 体脂率（%） |
| `morning_weight_confirmed` | `boolean` | 默认 `true` | 是否为晨起空腹状态确认 |
| `waist_cm`, `chest_cm`, `hip_cm`, `shoulder_cm`, `upper_arm_cm`, `thigh_cm`, `calf_cm` | `numeric(5,2)` | `NULL` 或 `(0, 300]` | 身体各部位围度（cm） |

### 域 3：`nutrition_targets`（版本化代谢与营养目标快照）

| 字段 | 类型 | 约束 / 边界 | 说明 |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | PK | 目标版本主键 |
| `user_id` | `uuid` | `REFERENCES auth.users(id) ON DELETE CASCADE` | 所属用户 |
| `effective_from` | `date` | `UNIQUE(user_id, effective_from)` | 目标生效日期 |
| `rmr_kcal` / `tdee_kcal` | `numeric(7,2)` | `(0, 10000]` / `(0, 15000]` | 静态代谢与总消耗（kcal） |
| `train_kcal` / `train_protein_g` / `train_carbs_g` / `train_fat_g` | `numeric` | 能量 `(0,15000]`；P `0..1000`；C `0..2000`；F `0..500` | 训练日营养目标 |
| `rest_kcal` / `rest_protein_g` / `rest_carbs_g` / `rest_fat_g` | `numeric` | 同上 | 休息日营养目标 |
| `calibration_delta_kcal` / `reason` | `integer` / `text` | `-1500 ~ 1500` | 本版本关联校准调整量及来源说明 |

### 域 4：`foods` 与 `meal_presets`（统一食物目录与模块化餐卡）

- **`foods`**（由旧版仅个人 `foods` 表与代码静态全局食物表合一，共管 `system` + `custom`）：
  - `source`: `'system' | 'custom'`；强制归属约束 `(source = 'system' AND user_id IS NULL AND slug IS NOT NULL) OR (source = 'custom' AND user_id IS NOT NULL)`。
  - `slug`: 系统食物幂等键（部分唯一索引 `idx_foods_slug_unique WHERE slug IS NOT NULL`），[systemFoods.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/seeds/systemFoods.ts) 仅更新 `source = 'system'`，**绝不覆盖 `custom` 数据**。
  - `weight_basis`: `'raw' | 'cooked' | 'ready_to_eat'`；`cooked_raw_ratio`: `> 0`。
  - 营养边界：`kcal_per_100g BETWEEN 0 AND 950`；`protein_g_per_100g` / `carbs_g_per_100g` / `fat_g_per_100g` 各自 `0 ~ 105`；**`protein_g_per_100g + carbs_g_per_100g + fat_g_per_100g <= 105`**。
  - `archived_at`: `timestamptz`，统一用于软归档。
- **`meal_presets`**：
  - 存放单餐（`breakfast` / `lunch` / `snack` / `dinner`）或整日（`day`）模块化食物组合（`items jsonb`），同样区分 `'system' | 'custom'` 与 `archived_at` 软归档。

### 域 5：`daily_logs` 与 `daily_log_items`（每日主表与不可变营养明细）

- **`daily_logs`**：按 `(user_id, recorded_on)` 唯一记录当日类型（`day_type: 'train' | 'rest'`）、`day_type_overridden`、`resistance_sets`（`0 ~ 100`）、`cardio_min`（`0 ~ 480`）、`meal_sections`（餐次配置 `jsonb` 数组）与 `completed` 打卡状态。
- **`daily_log_items`**：
  - `daily_log_id`: `REFERENCES public.daily_logs(id) ON DELETE CASCADE`。
  - `food_id`: `REFERENCES public.foods(id) ON DELETE RESTRICT`（防止误删已产生账单的食物）。
  - `weight_g`（`0 ~ 10000`）、`dine_out_multiplier`（`0.50 ~ 3.00`）、`hidden_oil_g`（`0 ~ 200`）。
  - 写入时强制快照：`food_name_snapshot`、`weight_basis_snapshot`、`snapshot_kcal`（`0 ~ 50000`）、`snapshot_protein_g`、`snapshot_carbs_g`、`snapshot_fat_g` 及 `snapshot_*_per_100g`。

---

## 4. 索引矩阵、防 N+1 查询与 ACID 事务

### 核心复合索引

| 表名 | 索引名 | 索引列 / 条件 | 用途 |
| :--- | :--- | :--- | :--- |
| `body_metrics` | `idx_body_metrics_user_recorded_desc` | `(user_id, recorded_on DESC)` | 21 天体重趋势与最近体测倒序读取 |
| `nutrition_targets` | `idx_nutrition_targets_user_effective_desc` | `(user_id, effective_from DESC)` | 查找某日生效的最近一次目标版本 |
| `foods` | `idx_foods_slug_unique` | `UNIQUE (slug) WHERE slug IS NOT NULL` | 系统食物与历史桩记录幂等匹配 |
| `foods` | `idx_foods_archived_source_name` | `(archived_at, source, name)` | 统一目录检索与过滤归档条目 |
| `foods` | `idx_foods_user_active` | `(user_id, created_at DESC) WHERE archived_at IS NULL` | 个人活跃食物列表快速加载 |
| `meal_presets` | `idx_meal_presets_user_active` | `(user_id, meal_slot) WHERE archived_at IS NULL` | 按餐次加载餐卡组合 |
| `daily_logs` | `idx_daily_logs_user_recorded_desc` | `(user_id, recorded_on DESC)` | 单日与 21 天打卡记录区间检索 |
| `daily_log_items` | `idx_daily_log_items_daily_log_id` | `(daily_log_id, meal_slot, sort_order)` | 单次联表/批量加载有序餐单明细 |
| `daily_log_items` | `idx_daily_log_items_food_id` | `(food_id) WHERE food_id IS NOT NULL` | `ON DELETE RESTRICT` 外键与合并扫描优化 |
| `daily_log_items` | `idx_daily_log_items_user_log` | `(user_id, daily_log_id)` | 用户维度隔离批量拉取 |

### 防 N+1 查询与 ACID 事务 RPC

- **单次批量水合（零 N+1）**：[AppProvider.tsx](file:///d:/Personal/健身/fitness-nutrition/src/components/app/AppProvider.tsx) 启动时通过仓储层并行发起 **6 条固定查询** 一次性拉取近 21+ 天打卡、`body_metrics`、`nutrition_targets`、统一 `foods` 目录与 `meal_presets`，不再按日期循环请求；单日查询 `getDailyLogByDate` / 区间查询 `listDailyLogsInRange` 使用 `daily_logs` 联查 `daily_log_items(...)` 单次返回。
- **原子 RPC 列表**（均为 `SECURITY INVOKER` + `SET search_path TO ''`）：
  1. `upsert_daily_log_v1(...)`：在单事务内 `UPSERT` `daily_logs` 并重建全部 `daily_log_items`（任一条目校验失败整日自动回滚）。
  2. `batch_update_foods_v2(p_updates)`：在单事务内批量修复多个自定义食物（例如营养审计一键修复），任一行越界则全体回滚。
  3. `archive_food_v1(p_food_id)`：对自定义食物设置 `archived_at` 软归档时间戳，不破坏既有历史账单引用。
  4. `merge_foods_v2(p_source_food_id, p_target_food_id)`：事务内迁移 `daily_log_items.food_id` 与 `meal_presets.items` 引用并软归档源食物，同时**保留历史 `snapshot_*` 数值不变**。
  5. `apply_meal_preset_v1(...)`：在单事务内读取餐卡与食物目录实时数值，自动计算并写入当前瞬间的 `snapshot_*` 到指定日期的 `daily_log_items`。
  6. `import_user_foods_v1(p_rows, p_atomic)`：批量导入自定义食物，支持原子模式。

---

## 5. 仓储解耦层（`src/db/`）

- [schema/index.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/schema/index.ts)：5 域持久化行类型（`snake_case`）与安全导入载荷结构定义。
- [validators/index.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/validators/index.ts)：Zod 运行时硬约束拦截器（热量 `0~950`、三宏和 `<=105`、体重 `25~300 kg`、体脂 `3%~65%`、有限数校验）。
- [seeds/systemFoods.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/seeds/systemFoods.ts)：46 条内置国标/市场参考系统食物幂等种子，仅按 `slug` 增量更新 `source = 'system'`。
- [repositories/](file:///d:/Personal/健身/fitness-nutrition/src/db/repositories/index.ts)：按域拆分为 `profileRepository`、`bodyMetricsRepository`、`nutritionTargetRepository`、`foodRepository`、`dailyLogRepository`、`backupRepository` 与 `mappers`，所有组件与 `src/lib/*Storage.ts` 已移除直接 `localStorage` 与裸表操作，统一经仓储访问；离线访客模式隔离收敛于 [localStore.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/localStore.ts)。

---

## 6. 迁移、回滚与备份恢复指南

### 版本化迁移与回滚

- **生产迁移文件**：
  - [20261211131000_five_domain_architecture_v2.sql](file:///d:/Personal/健身/fitness-nutrition/supabase/migrations/20261211131000_five_domain_architecture_v2.sql)（镜像：`src/db/migrations/001_five_domain_upgrade.up.sql`）
  - [20261211132000_migrate_legacy_to_five_domains.sql](file:///d:/Personal/健身/fitness-nutrition/supabase/migrations/20261211132000_migrate_legacy_to_five_domains.sql)（镜像：`src/db/migrations/002_migrate_legacy_data.up.sql`，内置事务级 `MIGRATION_PARITY_MISMATCH` 断言）
- **可回滚脚本**：
  - [002_migrate_legacy_data.down.sql](file:///d:/Personal/健身/fitness-nutrition/src/db/migrations/002_migrate_legacy_data.down.sql)：清空 5 域迁移数据（保留原有旧表完整无损）。
  - [001_five_domain_upgrade.down.sql](file:///d:/Personal/健身/fitness-nutrition/src/db/migrations/001_five_domain_upgrade.down.sql)：卸载 5 域新表/新 RPC 并还原 `foods` 旧列名与约束。
  - 上述双向流程已在 [PGlite 集成测试](file:///d:/Personal/健身/fitness-nutrition/tests/unit/db/pglite-integration.test.ts) 中验证通过。

### CLI 备份与迁移对账

```powershell
# 1. 导出全量基线 JSON（含 SHA-256 校验和与每日热量汇总）
npm run backup:all

# 2. 运行迁移后对账断言（100% 校验食物数、体测天数及所有历史日期热量/三大营养素）
npm run db:verify-parity -- --baseline backups/db-pre-refactor-<timestamp>.json --post <post-snapshot.json>

# 3. 校验迁移历史基线与全量测试/构建
npm run verify
```

### 应用内 SHA-256 一键导出与安全恢复

- 入口：工作台 **工具与周期设置 -> 数据备份与安全恢复**（[ToolsCycleWorkspace.tsx](file:///d:/Personal/健身/fitness-nutrition/src/components/workspaces/ToolsCycleWorkspace.tsx)），底层由 [src/db/backup.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/backup.ts) 与 [backupRepository.ts](file:///d:/Personal/健身/fitness-nutrition/src/db/repositories/backupRepository.ts) 驱动。
- **导出**：生成带 `schemaVersion: "2.0.0"` 与 `sha256` 摘要的完整 5 域 JSON 文件。
- **安全恢复**：导入时强制先比对 `sha256` 完整性摘要（防篡改/文件损坏），再通过 Zod Schema 对所有个人档案、体测、营养目标、自定义食物与每日打卡记录做全量消毒清洗，最后经仓储与事务 RPC 安全写回。
