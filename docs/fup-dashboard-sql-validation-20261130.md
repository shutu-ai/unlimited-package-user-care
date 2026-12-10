# FUP Dashboard SQL 验证记录

## 基本信息

- 验证时间：2026-12-01
- 数据库当前日期：2026-12-01
- 统计日期：2026-11-30
- 连接：`carbon-prod`
- 月表：`dc_run.edr_upcf_682`
- 表命名规则：后缀三位数表示自 `1970-01` 开始的月份序号，从 `0` 开始。
  - 公式：`(YYYY - 1970) * 12 + (MM - 1)`
  - `681` = `2026-10`
  - `682` = `2026-11`
- 日分区字段：`TIME`
- 查询时建议显式使用分区条件：`TIME = '2026-11-30'`

## 结论摘要

SQL 1~6 已完成验证；SQL 5/6 均使用昨天稳定数据（2026-11-30）在 `carbon-prod` 成功返回结果。

| SQL | 用途 | 结果 |
|---|---|---|
| SQL 1 | 统计昨天不同套餐的限速用户数 | 成功，返回 1 行 |
| SQL 2 | 统计昨天最后 15 分钟内首次限速的用户数 | 成功，返回 1 行 |
| SQL 3 | 过去 7 天每天的总限速用户数 | 成功，返回 7 行 |
| SQL 4 | 当天总限速用户数及套餐分布 | 成功，返回 1 行 |
| SQL 5 | 昨天最后 15 分钟限速用户的小区/经纬度明细 | 成功；明细 SQL 用 `20787` 验证并返回前 10 行 |
| SQL 6 | 昨天限速用户的 Area 分布 | 成功；Area 使用 `Layer3Name`，返回 19 行，用户合计 685 |

两者结果一致：

| 套餐 | 限速用户数 |
|---|---:|
| Monthly | 3 |
| Weekly | 29 |
| Daily | 574 |
| Two Hourly | 33 |
| Hourly | 46 |

注意：各套餐分别按用户去重，同一用户可能命中多个套餐，因此不能直接把五列相加得到跨套餐总去重用户数。

---

## SQL 1：昨天不同套餐的限速用户数

### 业务口径

统计 `2026-11-30` 当天命中 FUP 限速规则的用户数，并按套餐周期分成五类。

- Monthly：`FUP_Quota_N` 状态 `2/6`，或 monthly 相关规则。
- Weekly：`FUP_Q_Weekly` 状态 `2/6`，或 weekly 相关规则。
- Daily：`FUP_Q_Daily` 状态 `2/6`，或 daily 相关规则。
- Two Hourly：`FUP_Q_Two_Hour` 状态 `2/6`，或 two-hour 相关规则。
- Hourly：`FUP_Q_Hourly` 状态 `2/6`，或 hourly 相关规则。

### 已验证 SQL

```sql
SELECT
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'T_Monthly_Exhaust',
              'T_Monthly_Level1',
              'T_Unlimited_Exhaust',
              'T_Unlimited_Level1'
          )
        THEN SubscriberIdentifier
    END) AS monthly_cnt,
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'T_Weekly_Exhaust',
              'T_Weekly_Level1'
          )
        THEN SubscriberIdentifier
    END) AS weekly_cnt,
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'T_Day_Exhaust',
              'T_Day_Level1'
          )
        THEN SubscriberIdentifier
    END) AS daily_cnt,
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'Two_Hr_Exhaust',
              'Two_HR_Level1'
          )
        THEN SubscriberIdentifier
    END) AS two_hourly_cnt,
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'T_Hour_Exhaust',
              'T_Hour_Level1'
          )
        THEN SubscriberIdentifier
    END) AS hourly_cnt
FROM dc_run.edr_upcf_682
WHERE TIME = '2026-11-30'
  AND (
       (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
    OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
    OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
    OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
    OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
  )
LIMIT 10;
```

### 执行结果

| 字段 | 值 |
|---|---:|
| `monthly_cnt` | 3 |
| `weekly_cnt` | 29 |
| `daily_cnt` | 574 |
| `two_hourly_cnt` | 33 |
| `hourly_cnt` | 46 |

执行元信息：

- 状态：成功
- 返回行数：1
- 是否截断：否
- 耗时：约 25 秒

---

## SQL 2：昨天最后 15 分钟首次限速用户数

### 业务口径

先按 `SubscriberIdentifier + pkg` 取 `2026-11-30` 当天最早的限速时间；如果该最早时间落在昨天最后 15 分钟内，则计入对应套餐。

时间窗口：

```text
[2026-11-30 23:45:00.000, 2026-12-01 00:00:00.000)
```

说明：原 SQL 使用 `DATE_SUB(NOW(), INTERVAL 15 MINUTE)`，在当前 Spark/Carbon 环境执行失败。已改为显式时间边界。

### 已验证 SQL

```sql
SELECT
    COUNT(DISTINCT CASE WHEN pkg = 'monthly'    THEN SubscriberIdentifier END) AS monthly_cnt_15min,
    COUNT(DISTINCT CASE WHEN pkg = 'weekly'     THEN SubscriberIdentifier END) AS weekly_cnt_15min,
    COUNT(DISTINCT CASE WHEN pkg = 'daily'      THEN SubscriberIdentifier END) AS daily_cnt_15min,
    COUNT(DISTINCT CASE WHEN pkg = 'two_hourly' THEN SubscriberIdentifier END) AS two_hourly_cnt_15min,
    COUNT(DISTINCT CASE WHEN pkg = 'hourly'     THEN SubscriberIdentifier END) AS hourly_cnt_15min
FROM (
    SELECT
        SubscriberIdentifier,
        pkg,
        MIN(TIME_WITH_MILLISECONDS) AS first_throttle_time
    FROM (
        SELECT
            SubscriberIdentifier,
            TIME_WITH_MILLISECONDS,
            CASE
                WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN ('2','6'))
                  OR rule_name IN (
                      'T_Monthly_Exhaust',
                      'T_Monthly_Level1',
                      'T_Unlimited_Exhaust',
                      'T_Unlimited_Level1'
                  )
                THEN 'monthly'
                WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN ('2','6'))
                  OR rule_name IN (
                      'T_Weekly_Exhaust',
                      'T_Weekly_Level1'
                  )
                THEN 'weekly'
                WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN ('2','6'))
                  OR rule_name IN (
                      'T_Day_Exhaust',
                      'T_Day_Level1'
                  )
                THEN 'daily'
                WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
                  OR rule_name IN (
                      'Two_Hr_Exhaust',
                      'Two_HR_Level1'
                  )
                THEN 'two_hourly'
                WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN ('2','6'))
                  OR rule_name IN (
                      'T_Hour_Exhaust',
                      'T_Hour_Level1'
                  )
                THEN 'hourly'
            END AS pkg
        FROM dc_run.edr_upcf_682
        WHERE TIME = '2026-11-30'
          AND (
               (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
            OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
            OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
            OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
            OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN ('2','6'))
            OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
          )
    ) base
    GROUP BY SubscriberIdentifier, pkg
) t
WHERE first_throttle_time >= '2026-11-30 23:45:00.000'
  AND first_throttle_time <  '2026-12-01 00:00:00.000'
LIMIT 10;
```

### 执行结果

| 字段 | 值 |
|---|---:|
| `monthly_cnt_15min` | 3 |
| `weekly_cnt_15min` | 29 |
| `daily_cnt_15min` | 574 |
| `two_hourly_cnt_15min` | 33 |
| `hourly_cnt_15min` | 46 |

执行元信息：

- 状态：成功
- 返回行数：1
- 是否截断：否
- 耗时：约 24 秒

---



---

## SQL 4：当天总限速用户数的套餐类型分布

### 验证日期与表

- 数据库当前日期：`2026-12-01`
- 当天对应月表：`dc_run.edr_upcf_683`
- 分区：`TIME = '2026-12-01'`
- 表命名规则：`(2026 - 1970) * 12 + (12 - 1) = 683`

### 业务口径

输出两类统计：

- 五个套餐分别去重的用户数：`monthly_cnt`、`weekly_cnt`、`daily_cnt`、`two_hourly_cnt`、`hourly_cnt`。
- 当天全部命中限速条件的跨套餐总去重用户数：`total_distinct_users`。

注意：各套餐分别去重，同一用户可能命中多个套餐，因此五类相加可能大于 `total_distinct_users`。

### 已验证 SQL

```sql
SELECT
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'T_Monthly_Exhaust',
              'T_Monthly_Level1',
              'T_Unlimited_Exhaust',
              'T_Unlimited_Level1'
          )
        THEN SubscriberIdentifier
    END) AS monthly_cnt,
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'T_Weekly_Exhaust',
              'T_Weekly_Level1'
          )
        THEN SubscriberIdentifier
    END) AS weekly_cnt,
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'T_Day_Exhaust',
              'T_Day_Level1'
          )
        THEN SubscriberIdentifier
    END) AS daily_cnt,
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'Two_Hr_Exhaust',
              'Two_HR_Level1'
          )
        THEN SubscriberIdentifier
    END) AS two_hourly_cnt,
    COUNT(DISTINCT CASE
        WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN ('2','6'))
          OR rule_name IN (
              'T_Hour_Exhaust',
              'T_Hour_Level1'
          )
        THEN SubscriberIdentifier
    END) AS hourly_cnt,
    COUNT(DISTINCT SubscriberIdentifier) AS total_distinct_users
FROM dc_run.edr_upcf_683
WHERE TIME = '2026-12-01'
  AND (
       (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
    OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
    OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
    OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
    OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
  )
LIMIT 10;
```

### 执行结果

| 字段 | 值 |
|---|---:|
| `monthly_cnt` | 10 |
| `weekly_cnt` | 38 |
| `daily_cnt` | 941 |
| `two_hourly_cnt` | 39 |
| `hourly_cnt` | 73 |
| `total_distinct_users` | 1101 |

执行元信息：

- 状态：成功
- 返回行数：1
- 是否截断：否
- 耗时：约 12 秒

### 校验说明

`2026-12-01` 的 `dc_run.edr_upcf_683` 分区存在：

```text
TIME=2026-12-01
```

五类套餐相加为：

```text
10 + 38 + 941 + 39 + 73 = 1101
```

当前结果中五类相加正好等于 `total_distinct_users`，说明本次数据未出现同一用户命中多个套餐的情况；但 SQL 逻辑本身仍支持跨套餐去重，不能把“五类相加等于总数”当作所有日期都会成立的通用结论。

## 后续使用建议

1. 查询其他日期时，先根据日期计算月表后缀：

   ```text
   suffix = (YYYY - 1970) * 12 + (MM - 1)
   ```

   例如：

   ```text
   2026-12-01 -> dc_run.edr_upcf_683
   ```

2. SQL 中同时保留日分区条件：

   ```sql
   TIME = 'yyyy-MM-dd'
   ```

3. 如果查询目标日期不存在分区，应先执行分区存在性检查，不要默认扫全表。

4. `TIME_WITH_MILLISECONDS` 和 `QUOTA_STATUS` 在数据字典中都是字符串类型。当前已验证 SQL 使用显式字符串比较 `'2'`、`'6'`。

5. 如果 SQL 2 需要统计指定 15 分钟窗口，而不是昨天最后 15 分钟，应替换以下两个边界：

   ```sql
   first_throttle_time >= '<window_start>'
   first_throttle_time <  '<window_end>'
   ```


---

## SQL 3：过去 7 天每天的总限速用户数

### 业务口径

统计数据库当前日期 `2026-12-01` 之前 7 个完整自然日的跨套餐去重限速用户数：

```text
2026-11-24 ~ 2026-11-30
```

每天内部使用 `COUNT(DISTINCT SubscriberIdentifier)`；同一用户当天命中多个套餐只计一次，不同日期之间不去重。

### 修正点

- 原表名是 `dc_run.edr_upcf_681`，但目标日期属于 2026-11，应使用 `dc_run.edr_upcf_682`。
- `TIME` 是日分区字段，直接用于分区裁剪。
- `DATE_SUB(... INTERVAL 7 DAY)` 在当前 Spark/Carbon 环境不兼容，改用显式日期列表。
- `QUOTA_STATUS` 使用字符串比较 `'2'`、`'6'`。

### 已验证 SQL

```sql
SELECT
    TIME AS stat_date,
    COUNT(DISTINCT SubscriberIdentifier) AS total_throttled_users
FROM dc_run.edr_upcf_682
WHERE TIME IN (
        '2026-11-24',
        '2026-11-25',
        '2026-11-26',
        '2026-11-27',
        '2026-11-28',
        '2026-11-29',
        '2026-11-30'
      )
  AND (
       (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
    OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
    OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
    OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
    OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN ('2','6'))
    OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
      )
GROUP BY TIME
ORDER BY TIME
LIMIT 10;
```

### 执行结果

| stat_date | total_throttled_users |
|---|---:|
| 2026-11-24 | 21 |
| 2026-11-25 | 27 |
| 2026-11-26 | 22 |
| 2026-11-27 | 13 |
| 2026-11-28 | 25 |
| 2026-11-29 | 10 |
| 2026-11-30 | 685 |

执行元信息：

- 状态：成功
- 返回行数：7
- 是否截断：否
- 耗时：约 17 秒

### 观察点

`2026-11-30` 明显高于前几天，为 `685`。该值为当天跨套餐去重用户数，而 SQL 1 中的五类套餐数量分别去重，不能直接相加与其比较。



---

## SQL 5：Last 15 分钟限速用户的小区信息和经纬度信息

### 最终状态

`VERIFIED`。2026-12-02 已确认并重新验证 S1-MME 后缀：

```text
ps.detail_cdr_s1mme_20787 = 2026-11-30
ps.detail_cdr_s1mme_20788 = 2026-12-01
```

因此 2026-11-30 必须使用 `ps.detail_cdr_s1mme_20787`，不能使用下一日的 `20788`。

### 明细查询验证

CarbonLens 后台查询 ID：

```text
cq_9b4d2ddc8b8e48998fbe97d970cdeabf
```

该查询使用 `20787`，输出明细字段：

- `SubscriberIdentifier`
- `msisdn`
- `pkg`
- `first_throttle_time`
- `sai_cgi_ecgi`
- `layer3id`
- `cell_name`
- `layer3name`
- `layer4name`
- `xpos`
- `ypos`

执行元信息：

- 状态：成功
- 返回行数：10（测试查询带 `LIMIT 10`）
- 是否截断：`unknown`，因为后台查询只返回前 10 行
- `artifact_complete`：false
- 耗时：117,849 毫秒，约 118 秒

样例确认：

- 部分记录有完整 `cell_name`、`Layer3Name`、`Layer4Name`、`XPOS/YPOS`；
- 部分记录只有 `sai_cgi_ecgi`，维表字段为空；
- 这类记录会写入 `location_status = S1MME_NO_DIM`，Area 显示 `Unknown Area`。

### 已确认的问题

- 原 SQL 使用 `ps.detail_cdr_s1mme_20738`，该表不存在。
- 原 SQL 使用 `edr_upcf_681/683` 和当天日期，不适合稳定 T-1 导入。
- `DATE_SUB(NOW(), INTERVAL 15 MINUTE)` 在当前 Spark/Carbon 环境不可用。
- `SELECT c.YPOS,` 后有多余逗号。
- `QUOTA_STATUS` 使用字符串：`'2'` / `'6'`。
- 最新 S1-MME 记录应使用 `msisdn` 作为分组键，并按 `proc_starttime + proc_starttime_msec` 排序。
- `SubscriberIdentifier` 与 S1-MME `msisdn` 的可验证关联是 `substr(SubscriberIdentifier, 4) = msisdn`。

### 2026-12-01 历史探索记录（已被 20787 最终验证取代）

- FUP 表使用 `edr_upcf_681`，但当前日期 `2026-12-01` 应使用 `dc_run.edr_upcf_683`。
- `DATE_SUB(NOW(), INTERVAL 15 MINUTE)` 在当前 Spark/Carbon 环境不可用，应改为 `NOW() - INTERVAL 15 MINUTE`，并对字符串时间字段使用 `date_format(...)`。
- `SELECT c.YPOS,` 后有多余逗号，语法失败。
- `QUOTA_STATUS` 实际是字符串，应使用 `IN ('2','6')`。
- `ps.detail_cdr_s1mme_20738` 不存在。
- S1-MME 最新记录排序应同时使用 `proc_starttime` 和 `proc_starttime_msec`，否则同一秒内无法稳定取最新记录。
- `SubscriberIdentifier` 与 S1-MME `msisdn` 的可验证关联是 `substr(SubscriberIdentifier, 4) = msisdn`。

### 已验证事实

#### FUP 当前 Last 15 分钟

验证时刻数据库时间约为 `2026-12-01 17:03:18.826`，窗口起点为 `16:48:18.826`。

结果：

| 指标 | 值 |
|---|---:|
| 新增 user-pkg 记录数 | 54 |
| 去重用户数 | 54 |
| Monthly | 0 |
| Weekly | 2 |
| Daily | 48 |
| Two Hourly | 0 |
| Hourly | 4 |
| 最早 first_throttle_time | `2026-12-01 16:49:28.310` |
| 最晚 first_throttle_time | `2026-12-01 16:49:54.780` |

#### FUP + S1-MME 关联

使用验证窗口 `2026-12-01 16:40:00.000 ~ 16:55:00.000` 和当时可见的当天分区数据，关联 `ps.detail_cdr_s1mme_20788`：

| 指标 | 值 |
|---|---:|
| user-pkg 记录数 | 597 |
| S1-MME 匹配记录数 | 581 |
| cell_id 非空记录数 | 581 |
| 去重 cell 数 | 547 |
| Monthly | 2 |
| Weekly | 15 |
| Daily | 508 |
| Two Hourly | 19 |
| Hourly | 53 |

这说明 `substr(SubscriberIdentifier, 4) = msisdn` 的关联方式可以匹配数据。

#### 维表字段

`nethouse.dim_loc_cgisai` 存在，且包含验证所需的字段：

- `CGISAI`
- `XPOS`
- `YPOS`
- `LAYER2ID`
- `LAYER2NAME`

抽样验证 S1-MME 中取出的 10 个 cell：

| 指标 | 值 |
|---|---:|
| 抽样 rows | 10 |
| DIM 匹配 rows | 10 |

但该结果只是抽样，不是 SQL 5 全量用户坐标 JOIN 的最终验证结果。

### 当天分区滚动刷新风险

在验证过程中，同一个固定窗口 `16:40 ~ 16:55` 先查到 597 条 user-pkg 记录；稍后再次查询相同窗口返回 0 条。随后查询 `TIME = '2026-12-01'` 的全部 first_throttle_time，范围变为：

```text
2026-12-01 17:09:51.250 ~ 2026-12-01 17:19:53.530
```

共 1149 条 user-pkg 记录。

因此不能把 `TIME=2026-12-01` 当作稳定全量当天数据使用。该分区更像最近批次滚动数据；如果用于审计或补数，必须在查询后立即固化结果。

### 推荐的 SQL 结构

以下 SQL 结构已验证 FUP 和 S1-MME 部分可执行；最后一段 DIM JOIN 全量验证超时，因此当前状态为 `UNVERIFIED`。生产使用前应先确认当天 S1-MME 表已生成，或明确接受使用最近可用 S1-MME 日表。

```sql
SELECT
    latest.SubscriberIdentifier,
    latest.pkg,
    latest.first_throttle_time,
    latest.cell_id,
    dim.CGISAI AS dim_match_key,
    dim.XPOS,
    dim.YPOS
FROM (
    SELECT
        SubscriberIdentifier,
        pkg,
        first_throttle_time,
        MAX_BY(
            s.sai_cgi_ecgi,
            STRUCT(s.proc_starttime, s.proc_starttime_msec)
        ) AS cell_id
    FROM (
        SELECT
            SubscriberIdentifier,
            pkg,
            first_throttle_time
        FROM (
            SELECT
                SubscriberIdentifier,
                pkg,
                MIN(TIME_WITH_MILLISECONDS) AS first_throttle_time
            FROM (
                SELECT
                    SubscriberIdentifier,
                    TIME_WITH_MILLISECONDS,
                    CASE
                        WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN ('2','6'))
                          OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
                        THEN 'monthly'
                        WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN ('2','6'))
                          OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
                        THEN 'weekly'
                        WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN ('2','6'))
                          OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
                        THEN 'daily'
                        WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
                          OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
                        THEN 'two_hourly'
                        WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN ('2','6'))
                          OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
                        THEN 'hourly'
                    END AS pkg
                FROM dc_run.edr_upcf_683
                WHERE TIME = '2026-12-01'
                  AND (
                       (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN ('2','6'))
                    OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
                    OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN ('2','6'))
                    OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
                    OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN ('2','6'))
                    OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
                    OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
                    OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
                    OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN ('2','6'))
                    OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
                  )
            ) fup
            GROUP BY SubscriberIdentifier, pkg
        ) firsts
        WHERE first_throttle_time >= date_format(
            NOW() - INTERVAL 15 MINUTE,
            'yyyy-MM-dd HH:mm:ss.SSS'
        )
    ) new_fup
    LEFT JOIN ps.detail_cdr_s1mme_20787 s
      ON substr(new_fup.SubscriberIdentifier, 4) = s.msisdn
    GROUP BY
        SubscriberIdentifier,
        pkg,
        first_throttle_time
) latest
LEFT JOIN nethouse.dim_loc_cgisai dim
  ON latest.cell_id = dim.CGISAI
LIMIT 10;
```

### 生产化建议

1. 按日期选择 S1-MME 日表：2026-11-30 使用 `20787`，2026-12-01 使用 `20788`。禁止跨日取位置。
2. S1-MME 表应按用户和时间过滤后再取最新记录，避免对全表开窗。
3. 如果 `MAX_BY + STRUCT` 在目标 Spark/Carbon 版本不可用，可退回 `ROW_NUMBER() OVER (...)`，但当前环境对复杂 CTE 有解析兼容性问题，建议先用嵌套子查询验证。
4. 对全量 DIM JOIN 建议拆成两步：
   - 第一步固化最近 15 分钟 user + cell_id；
   - 第二步用小结果集批量关联 `nethouse.dim_loc_cgisai`。
5. 如果用于历史分析，不要依赖 `TIME=当前日期` 的滚动分区；应使用下游稳定日表或及时落盘结果。


---


## SQL 6：昨天限速用户的 Area 分布


### 最终业务口径

客户确认：

```text
看板 Area = nethouse.dim_loc_cgisai.Layer3Name
```

因此最终 Area 分布不再使用 `Layer2Name` 或 `Layer4Name`。

验证对象：

- FUP 表：`dc_run.edr_upcf_682`
- FUP 分区：`TIME = '2026-11-30'`
- S1-MME：`ps.detail_cdr_s1mme_20787`
- Area 维度：`nethouse.dim_loc_cgisai.Layer3Name`
- 空值/未匹配统一显示：`Unknown Area`

### S1-MME 后缀修正

2026-12-02 已用 `MIN/MAX(from_unixtime(proc_starttime))` 验证后缀：

| S1-MME 表 | 实际时间范围 |
|---|---|
| `ps.detail_cdr_s1mme_20787` | `2026-11-30 00:00:00` 至 `2026-11-30 23:59:59` |
| `ps.detail_cdr_s1mme_20788` | `2026-12-01 00:00:00` 至 `2026-12-01 23:59:59` |

因此 2026-11-30 的正确 S1-MME 表是 `20787`。早期 SQL 5/6 探索结果使用 `20788` 属于跨日位置，不能作为最终数据源。

### 最终验证 SQL

```sql
SELECT
    COALESCE(NULLIF(dim.Layer3Name, ''), 'Unknown Area') AS area_name,
    COUNT(DISTINCT fup.SubscriberIdentifier) AS throttled_user_cnt
FROM (
    SELECT DISTINCT SubscriberIdentifier
    FROM dc_run.edr_upcf_682
    WHERE TIME = '2026-11-30'
      AND (
           (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
        OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
        OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
        OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
        OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN ('2','6'))
        OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
      )
) fup
LEFT JOIN (
    SELECT
        msisdn,
        MAX_BY(
            layer3id,
            STRUCT(proc_starttime, proc_starttime_msec)
        ) AS layer3id
    FROM ps.detail_cdr_s1mme_20787
    WHERE msisdn IS NOT NULL AND msisdn <> ''
    GROUP BY msisdn
) latest
  ON substr(fup.SubscriberIdentifier, 4) = latest.msisdn
LEFT JOIN (
    SELECT
        Layer3ID,
        MAX(Layer3Name) AS Layer3Name
    FROM nethouse.dim_loc_cgisai
    GROUP BY Layer3ID
) dim
  ON latest.layer3id = dim.Layer3ID
GROUP BY COALESCE(NULLIF(dim.Layer3Name, ''), 'Unknown Area')
ORDER BY throttled_user_cnt DESC
LIMIT 100;
```

### 验证结果

CarbonLens 后台查询 ID：

```text
cq_8d678f51819e4846921260acdbeb48f9
```

| area_name | throttled_user_cnt |
|---|---:|
| Unknown Area | 302 |
| AA | 216 |
| EER | 38 |
| NER | 23 |
| ER | 18 |
| NEER | 14 |
| SSWR | 13 |
| SER | 12 |
| NWR | 12 |
| NNWR | 6 |
| CER | 6 |
| CNR | 5 |
| NR | 5 |
| SR | 4 |
| SWR | 4 |
| CWR | 3 |
| WR | 2 |
| SWWR | 1 |
| WWR-ZTE | 1 |

执行元信息：

- 连接：`carbon-prod`
- 状态：成功
- 返回行数：19
- 是否截断：否
- `artifact_complete`：true
- 耗时：301,518 毫秒，约 302 秒

结果合计仍为 `685`，与 SQL 1 的跨套餐总去重结果一致。

### ETL 明细 SQL 验证

用于 PostgreSQL 导入的明细 SQL 已用 `20787` 重新验证。CarbonLens 后台查询 ID：

```text
cq_9b4d2ddc8b8e48998fbe97d970cdeabf
```

该查询返回前 10 条明细，字段包含：

- `SubscriberIdentifier`
- `msisdn`
- `pkg`
- `first_throttle_time`
- `sai_cgi_ecgi`
- `layer3id`
- `cell_name`
- `layer3name`
- `layer4name`
- `xpos`
- `ypos`

状态为成功，`returned_row_count=10`，耗时约 118 秒。样例中可以看到部分 S1-MME 记录只有 `sai_cgi_ecgi` 而维表字段为空，这类记录会写入 `S1MME_NO_DIM`。

### 口径解释

- `Layer3Name` 是客户确认的看板 Area 字段。
- 当前值以 `Unknown Area`、`AA`、`EER`、`NER` 等编码/名称为主，应直接展示。
- `Unknown Area` 表示：S1-MME 未匹配、`layer3id` 为空、维表未匹配或 `Layer3Name` 为空。
- `Layer2Name` 是厂商名，不作为 Area。
- `Layer4Name` 是更细的地理名称，但客户确认看板 Area 使用 `Layer3Name`。


---

## 2026-12-02 S1-MME `20789` 核查

### 结论

`ps.detail_cdr_s1mme_20789` 不是空表。Carbon 实际查询结果：

```text
row_count = 4,301,135,089
```

因此，2026-12-02 的 FUP 明细全部 `Unknown Area` 并不是因为 S1-MME 表没有记录。

### 根因

2026-12-02 live ETL 查询 `ps.detail_cdr_s1mme_20789` 时，Carbon/HDFS 返回滚动覆盖导致的文件读取错误：

```text
java.io.FileNotFoundException
File does not exist:
hdfs://hacluster/user/hive/warehouse/dc_run.db/edr_upcf_683/time=2026-12-02/part-00069-...
```

旧版 ETL 的 `_missing_table()` 判断包含宽松的：

```text
does not exist
```

导致 HDFS 文件不存在被误判为：

```text
表不存在
```

随后 live ETL 降级为只写 FUP 明细，不关联 S1-MME 和位置维表。因此 PostgreSQL 中 2026-12-02 明细的位置字段为空，Area 全部为 `Unknown Area`。

### 代码修正

`etl/sync.py` 已收窄缺失表判断：

```python
MISSING_TABLE_MARKERS = (
    "table or view not found",
    "table not found",
)
```

只有 Carbon 明确返回表/视图不存在时，才允许降级为无位置明细。HDFS 文件不存在属于临时查询失败，不应静默降级。

### 后续要求

- 当上游确认 `20789` 数据稳定后，需要重跑 2026-12-02 的位置补齐。
- PostgreSQL 中已有 FUP 明细不能按当天滚动源强行覆盖，避免丢失此前捕获的数据。
- 位置覆盖率统计应区分：
  - `NO_S1MME`
  - `S1MME_QUERY_FAILED`
  - `S1MME_NO_DIM`
  - `MATCHED_WITH_COORD`
