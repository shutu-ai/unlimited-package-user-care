


SELECT  left(TIME_WITH_MILLISECONDS,10) as mytime,count(1)
FROM dc_run.edr_upcf_682
group by 1










SELECT b.msisdn,TIME_WITH_MILLISECONDS,
    CASE 
        WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
        THEN SubscriberIdentifier END AS monthly_cnt,
    CASE 
        WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
        THEN SubscriberIdentifier END AS weekly_cnt,
    CASE 
        WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
        THEN SubscriberIdentifier END AS daily_cnt,
    CASE 
        WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
        THEN SubscriberIdentifier END AS two_hourly_cnt,
    CASE 
        WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
        THEN SubscriberIdentifier END AS hourly_cnt
FROM dc_run.edr_upcf_682 a inner join bob.complaint_unlimited_users b on right(a.MSISDN,9)=b.MSISDN
WHERE (
       (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
    OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
    OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
    OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
    OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
  );
  
  



select count(1)
FROM dc_run.edr_upcf_681 a inner join bob.complaint_unlimited_users b on right(a.MSISDN,9)=b.MSISDN


select * from bob.complaint_unlimited_users limit 10;











1.统计当天不同套餐的限速用户数：

SELECT 
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
        THEN SubscriberIdentifier END) AS monthly_cnt,
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
        THEN SubscriberIdentifier END) AS weekly_cnt,
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
        THEN SubscriberIdentifier END) AS daily_cnt,
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
        THEN SubscriberIdentifier END) AS two_hourly_cnt,
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
        THEN SubscriberIdentifier END) AS hourly_cnt
FROM dc_run.edr_upcf_681
WHERE TIME_WITH_MILLISECONDS >= CAST(NOW() AS DATE)
  AND (
       (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
    OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
    OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
    OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
    OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
  );
  
  
  
  
2.统计Last 15 minutes 不同套餐被限速用户数：

SELECT 
    COUNT(DISTINCT CASE WHEN pkg = 'monthly'    THEN SubscriberIdentifier END) AS monthly_cnt_15min,
    COUNT(DISTINCT CASE WHEN pkg = 'weekly'     THEN SubscriberIdentifier END) AS weekly_cnt_15min,
    COUNT(DISTINCT CASE WHEN pkg = 'daily'      THEN SubscriberIdentifier END) AS daily_cnt_15min,
    COUNT(DISTINCT CASE WHEN pkg = 'two_hourly' THEN SubscriberIdentifier END) AS two_hourly_cnt_15min,
    COUNT(DISTINCT CASE WHEN pkg = 'hourly'     THEN SubscriberIdentifier END) AS hourly_cnt_15min
FROM (
    -- 第二层：按用户+套餐取当天最早限速时间
    SELECT 
        SubscriberIdentifier,
        pkg,
        MIN(TIME_WITH_MILLISECONDS) AS first_throttle_time
    FROM (
        -- 第一层：限定当天 + 标记每条记录归属的套餐
        SELECT 
            SubscriberIdentifier,
            TIME_WITH_MILLISECONDS,
            CASE 
                WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
                THEN 'monthly'
                WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
                THEN 'weekly'
                WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
                THEN 'daily'
                WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
                THEN 'two_hourly'
                WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
                THEN 'hourly'
            END AS pkg
        FROM dc_run.edr_upcf_681
        WHERE TIME_WITH_MILLISECONDS >= CAST(NOW() AS DATE)   -- 限定当天
          AND (
               (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
            OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
            OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
            OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
            OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
          )
    ) base
    GROUP BY SubscriberIdentifier, pkg
) t
WHERE first_throttle_time >= DATE_SUB(NOW(), INTERVAL 15 MINUTE);  -- 当天首次出现落在过去15分钟内



3. 过去一周每天的总限速用户数（跨套餐去重）
SELECT 
    DATE_FORMAT(TIME_WITH_MILLISECONDS, 'yyyy-MM-dd') AS stat_date,
    COUNT(DISTINCT SubscriberIdentifier) AS total_throttled_users
FROM dc_run.edr_upcf_681
WHERE TIME_WITH_MILLISECONDS >= DATE_SUB(CAST(NOW() AS DATE), INTERVAL 7 DAY)
  AND TIME_WITH_MILLISECONDS < CAST(NOW() AS DATE)
  AND (
       (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
    OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
    OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
    OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
    OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
  )
GROUP BY DATE_FORMAT(TIME_WITH_MILLISECONDS, 'yyyy-MM-dd')
ORDER BY stat_date;

4.当天总限速用户数的套餐类型分布
SELECT 
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
        THEN SubscriberIdentifier END) AS monthly_cnt,
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
        THEN SubscriberIdentifier END) AS weekly_cnt,
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
        THEN SubscriberIdentifier END) AS daily_cnt,
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
        THEN SubscriberIdentifier END) AS two_hourly_cnt,
    COUNT(DISTINCT CASE 
        WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN (2,6)) 
          OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
        THEN SubscriberIdentifier END) AS hourly_cnt,
    COUNT(DISTINCT SubscriberIdentifier) AS total_distinct_users
FROM dc_run.edr_upcf_681
WHERE TIME_WITH_MILLISECONDS >= CAST(NOW() AS DATE)
  AND (
       (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
    OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
    OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
    OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
    OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
  );
  
  
5.统计last 15 minutes限速用户的小区信息和经纬度信息。
SELECT 
    a.SubscriberIdentifier,
    a.pkg,
    a.first_throttle_time,
    b.SAI_CGI_ECGI,
    c.XPOS,
    c.YPOS,
FROM (
    -- 过去15分钟新增限速用户（当天最早记录落在15分钟内）
    SELECT 
        SubscriberIdentifier,
        pkg,
        MIN(TIME_WITH_MILLISECONDS) AS first_throttle_time
    FROM (
        SELECT 
            SubscriberIdentifier,
            TIME_WITH_MILLISECONDS,
            CASE 
                WHEN (quota_name IN ('FUP_Quota_N') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
                THEN 'monthly'
                WHEN (quota_name IN ('FUP_Q_Weekly') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
                THEN 'weekly'
                WHEN (quota_name IN ('FUP_Q_Daily') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
                THEN 'daily'
                WHEN (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
                THEN 'two_hourly'
                WHEN (quota_name IN ('FUP_Q_Hourly') AND QUOTA_STATUS IN (2,6)) 
                  OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
                THEN 'hourly'
            END AS pkg
        FROM dc_run.edr_upcf_681
        WHERE TIME_WITH_MILLISECONDS >= CAST(NOW() AS DATE)
          AND (
               (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
            OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
            OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
            OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
            OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
          )
    ) base
    GROUP BY SubscriberIdentifier, pkg
    HAVING MIN(TIME_WITH_MILLISECONDS) >= DATE_SUB(NOW(), INTERVAL 15 MINUTE)
) a
LEFT JOIN (
    -- 每个用户当天最新的一条 S1-MME 记录（取当前所在小区）
    SELECT 
        MSISDN,
        SAI_CGI_ECGI,        -- 按需确认实际字段名
        ROW_NUMBER() OVER (PARTITION BY MSISDN ORDER BY PROC_STARTTIME DESC) AS rn
    FROM ps.detail_cdr_s1mme_20738
) b 
    ON substr(a.SubscriberIdentifier,4) = b.MSISDN 
   AND b.rn = 1
LEFT JOIN nethouse.dim_loc_cgisai c
    ON b.SAI_CGI_ECGI = c.CGISAI;
	

6.统计当天限速用户的区域分布
SELECT 
    COALESCE(c.Layer2Name, 'Unknow Area') AS layer2_name,
    COUNT(DISTINCT a.SubscriberIdentifier) AS throttled_user_cnt
FROM (
    -- 当天所有限速用户（去重）
    SELECT DISTINCT SubscriberIdentifier
    FROM dc_run.edr_upcf_681
    WHERE TIME_WITH_MILLISECONDS >= CAST(NOW() AS DATE)
      AND (
           (quota_name IN ('FUP_Quota_N')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Monthly_Exhaust','T_Monthly_Level1','T_Unlimited_Exhaust','T_Unlimited_Level1')
        OR (quota_name IN ('FUP_Q_Weekly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Weekly_Exhaust','T_Weekly_Level1')
        OR (quota_name IN ('FUP_Q_Daily')    AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Day_Exhaust','T_Day_Level1')
        OR (quota_name IN ('FUP_Q_Two_Hour') AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('Two_Hr_Exhaust','Two_HR_Level1')
        OR (quota_name IN ('FUP_Q_Hourly')   AND QUOTA_STATUS IN (2,6)) OR rule_name IN ('T_Hour_Exhaust','T_Hour_Level1')
      )
) a
LEFT JOIN (
    -- 每个用户当天最新一条 S1-MME 记录（取当前区域）
    SELECT 
        MSISDN,
        Layer2ID,
        ROW_NUMBER() OVER (PARTITION BY IMSI ORDER BY PROC_STARTTIME DESC) AS rn
    FROM ps.detail_cdr_s1mme_20738
) b 
    ON substr(a.SubscriberIdentifier,4) = b.MSISDN 
   AND b.rn = 1
LEFT JOIN nethouse.dim_loc_cgisai c
    ON b.Layer2ID = c.Layer2ID
GROUP BY COALESCE(c.Layer2Name, 'Unknow Area')
ORDER BY throttled_user_cnt DESC;