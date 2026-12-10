# Dashboard设计效果图及功能说明

| 项目 | 内容 |
| --- | --- |
| Dashboard 名称 | Unlimited Package User Care |
| 设计分辨率 | 1920 × 1080 |
| 效果图来源 | `截屏/p2.png` |
| 版本 | V1.0 |

## 1. Dashboard 效果图

![Unlimited Package User Care Dashboard](../截屏/p2.png)

## 2. 整体布局

| 区域 | 页面内容 | 设计说明 |
| --- | --- | --- |
| 顶部标题栏 | Telecom Operations 标识、报表标题、Last refresh 和日期 | 深蓝大屏风格，突出运营监控场景 |
| 第一行 KPI | Today Total、Monthly PACK、Weekly PACK、Daily PACK、2 Hour PACK、Hourly PACK | 展示当天限速用户总规模和套餐结构 |
| 第二行 KPI | New Limited Total、Monthly PACK、Weekly PACK、Daily PACK、2 Hour PACK、Hourly PACK | 展示最近 15 分钟新增限速用户 |
| 左侧主视图 | New Limited Users Last 15min 地图 | 使用矢量地图和黄色发光点展示新增限速用户位置 |
| 右侧图表栏 | Total FUP User per Day、FUP User per PACK Type、FUP User per Area | 从时间、套餐和区域三个维度展开分析 |
| 筛选条 | 激活筛选条件和 Clear All | 仅在存在筛选条件时出现，不挤占主视图空间 |

## 3. 页面模块功能

| 模块 | 功能 |
| --- | --- |
| 标题栏 | 展示报表名称、最后刷新时间、当前日期和业务主题 |
| Today KPI | 展示当天限速用户总数及五类套餐用户数 |
| New Limited KPI | 展示最近 15 分钟新增限速用户总数及五类套餐新增用户数 |
| 地图面板 | 展示最近 15 分钟新增限速用户；提供 All Areas、All PACK Types 下拉筛选；显示 Live Data、当前时间范围、比例尺、指北针、缩放控件和图例 |
| Total FUP User per Day | 柱状图展示过去 7 天每日限速用户总数，顶部显示数值和日期范围 |
| FUP User per PACK Type | 环形图展示 Total 和五类套餐占比，右侧图例显示类型、数量和百分比 |
| FUP User per Area | 柱状图展示区域用户数排名，支持 Top 5 Areas、Top 10 Areas 和 All Areas 切换 |
| 用户详情弹窗 | 点击地图点后展示 MSISDN、Package、FUP Time、Home Cell、Area 和 Region |

## 4. 核心交互

| 操作 | Dashboard 响应 |
| --- | --- |
| 点击 Today 或 New Limited KPI 卡片 | 设置对应套餐筛选，KPI、地图、趋势图、套餐图和区域图同步刷新 |
| 点击 Total FUP User per Day 柱子 | 切换到选中日期，Today KPI 展示该日汇总，筛选条显示 Viewing Date |
| 点击环形图扇区或套餐图例 | 设置套餐筛选；再次点击同一套餐取消筛选 |
| 点击 FUP User per Area 柱子 | 设置区域筛选；再次点击同一区域取消筛选 |
| 地图下拉框选择区域 | 过滤地图点和右侧图表，标题显示当前区域 |
| 地图下拉框选择套餐 | 过滤地图点和右侧图表，筛选状态同步到 KPI 和图例 |
| 点击地图事件点 | 展示用户和位置详情，可点击关闭按钮返回地图 |
| 点击筛选标签 × | 删除对应筛选条件并刷新数据 |
| 点击 Clear All | 清空日期、套餐和区域筛选，恢复当前实时视图 |
| 页面自动刷新 | 每 10 秒刷新演示事件和最后刷新时间；当前 15 分钟窗口与当日汇总同步更新 |

## 5. 视觉设计规范

| 设计项 | 取值或规则 |
| --- | --- |
| 主背景 | 深蓝、深灰蓝渐变 |
| 主色 | 蓝色、青蓝色 |
| 正常或增长指标 | 绿色数值 |
| 新增限速警示 | 黄色、金色高亮 |
| 面板样式 | 半透明深色底、细线边框、轻微发光效果 |
| 地图点样式 | 黄色圆点、光晕和描边；选中点使用高亮环 |
| 图表标签 | 关键柱体显示数值，辅助信息使用小号灰蓝色文字 |
| 大屏适配 | 以 1920 × 1080 为基准，向下适配 1366 × 768 和 1600 × 900，向上适配 2560 × 1440 |
| 一屏展示 | 常规桌面分辨率下标题栏、KPI、地图和图表在一屏内布局 |
| 空态设计 | 无匹配事件时地图显示 No matching events，并提示调整筛选条件 |

## 6. 效果图关键数据示例

| 区域 | 效果图中的示例数据 |
| --- | --- |
| Today | Total 100，Monthly 20，Weekly 21，Daily 28，2 Hour 14，Hourly 17 |
| New Limited Last 15min | Total 18，Monthly 2，Weekly 6，Daily 6，2 Hour 2，Hourly 2 |
| Total FUP User per Day | 09/23 至 09/29 的每日用户数为 165、250、240、174、171、228、100 |
| FUP User per PACK Type | Total 100；Monthly 20.0%，Weekly 21.0%，Daily 28.0%，2 Hour 14.0% |
| FUP User per Area | 前十区域为 Giza、Cairo、New Cairo、Nasr、Helio、6 Oct、Alex、Maadi、Mansoura、Shubra |
| 地图 | North、West、East、South Area 中展示最近 15 分钟新增限速用户点，主要热点集中在南部城市密集区 |
