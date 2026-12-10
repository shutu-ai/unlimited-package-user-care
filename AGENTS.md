# AGENTS.md

## FUP Carbon→PostgreSQL ETL 运维指引

### 代码与部署拓扑
- ETL 源码在本仓库 `etl/`（`sync.py` 为核心），打包件 = `etl/ + deploy/ + vendor/`，测试在 `etl/tests/`（`py -3 -m unittest etl.tests.*`，12 个用例）。
- 部署目标：SSH Manager `test-server`（10.125.189.196）→ `/opt/unlimited-fup-carbon-sync`（root 属主，需 sudo；sudo 密码走 ssh-manager 配置，禁止在会话中打印凭据）。
- 调度：`/etc/cron.d/unlimited-fup-carbon-sync`，**只有 live `*/5` + `--window-minutes 20`**（2026-12-03 方案 A：滚动 20 分钟重叠窗口，ON CONFLICT 去重，最大入库延迟 ~7 分钟）。daily T-1 重建已禁用并注释（原因见下），且 `aged_dates` 守卫在代码级禁止历史日期批次同步。
- 数据目标：SSH Manager `bns1`（10.186.8.119）PostgreSQL（`/usr/local/pgsql/bin/psql`，用 `sudo -u postgres` 执行）库 `unlimited_package_user_care`，schema `dashboard`：`fup_user_detail` + 3 张汇总表 + `etl_sync_state`。
- `/etc/znexus-carbon-sync.*` 是另一个独立服务（cloudphone 销售同步），与本 ETL 无关，不要动。

### Carbon 源表（connection: carbon-prod）
- FUP 事件：`dc_run.edr_upcf_{月后缀}`，月后缀 = `(YYYY-1970)*12 + MM-1`，按 `TIME` 日分区过滤。
- 位置（优先级 S1-MME→GbIUPS→AIU_MM）：`ps.detail_cdr_s1mme_{N}` / `ps.detail_cdr_gbiups_{N}` / `cs.tdr_aiu_mm_{N}`，N = 目标日的 epoch 天数。区域/坐标维表 `nethouse.dim_loc_cgisai`（join key `CGISAI`，区域取 `Layer3Name`）。
- **AIU_MM 没有 sai_cgi_ecgi 列**，位置 = `concat(mcc, mnc, lac, ci)`（13 位，与维表格式一致，已验证）。
- **关键陷阱：EDR 匹配行在"活跃月表"内数小时衰减**（quota 状态被压缩重置）。旧月表（闭月）数据冻结保留——如 11/30 在 682 仍剩 1067 匹配行，而 12/01 在活跃表 683 只剩 17 行。因此历史日期重建有时能读出残片、有时读不出，**但无论如何都会把 PG 已积累历史洗掉**——已用 `aged_dates` 守卫在代码级禁止批次路径同步早于今天的日期（live 增量累积是唯一采集方式）。
- CDR 位置表入库滞后实测 ~8 小时；位置查询按业务口径**不限时间窗**（全表 MAX_BY 取最新），实测单轮 ~2 分钟。
- 待办：re-enrichment 任务（对 PG 已有 Unknown 行回查位置，不重读 FUP 源）。

### 服务器怪癖
- 时钟/时区三处不一致：test-server = EAT(UTC+3)，bns1 PG 时区标 `+08` 但时钟疑为 EAT 本地时间——比较 `loaded_at` 时别用 UTC 换算，直接用同标签时间戳。
- `/etc/znexus-carbon-sync.json`、`/etc/unlimited-fup-carbon-sync.json`、`/opt/*` 均 root-only；journalctl 对 paas 无权限（`systemctl status` 可用）。
- ssh_execute_sudo 会按 `;`/`&&` 拆段、只对第一段提权——多步 root 操作必须用 `bash -c '...'` 包成单段。
- test-server 上 sudo 需要 tty 密码：用 ssh_manager 的 `ssh_execute_sudo`（不要手写 `sudo -n`）。

### 变更流程（已验证）
1. 改本仓库 `etl/` → 跑 `etl/tests` 全绿。
2. 打包：临时目录组装 `unlimited-fup-carbon-sync/{etl,deploy,vendor}`（剔除 `__pycache__`）→ `tar czf`。
3. `ssh_upload` 到 test-server `/home/paas/` → `ssh_execute_sudo` 用 `bash -c` 单段：先 `cp -a` 备份 `/opt/.../etl` 为 `etl.bak-*`，再解包覆盖、`find ... -name __pycache__ -exec rm -rf {} +`（陈旧 pyc 会导致旧代码继续生效）。
4. 验证：`--dry-run --date <今天>`（dry-run 不写状态、不锁库），再看 `/opt/unlimited-fup-carbon-sync/logs/live.log` 与 bns1 `dashboard.etl_sync_state`。

### 看板（bns1:19090）与坐标陷阱（2026-12-03 踩坑实录）
- 看板服务：bns1 up-dashboard.service，/opt/fup-dashboard/（Go 内嵌前端 + 磁盘底图 /opt/fup-dashboard/basemaps/），端口 19090；index.html 已加 Cache-Control: no-cache（部署后无需强刷）。
- **
ethouse.dim_loc_cgisai.XPOS/YPOS 是经纬度×10⁶（微度），不是 Web Mercator 米**。转换公式 = ÷1000000。曾因按 Mercator 公式换算导致坐标飞出地球、地图无点（存量 4624 行已反解修复，原始值备份在 dashboard.fup_user_detail_coord_bak_20261203）。
- 前端时间锚点 = 数据中最后一个时间窗的 windowStart（EAT）；右上角时钟按 EAT 显示，不用 UTC——曾因此误判数据滞后。
- filteredEvents 的时间比较必须用 Date 对象（fupTime 带 +03:00，windowStart 是 Z 格式，字符串比较必错）。
- /api/dashboard 已 gzip（~4MB→900KB）+ 15s 缓存；maplibre 调试可用 window.__fupMap。
