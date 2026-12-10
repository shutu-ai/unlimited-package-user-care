-- SQL 6 / {d.isoformat()} Area distribution
-- Area = nethouse.dim_loc_cgisai.Layer3Name
-- Location priority: S1-MME -> GbIUPS -> AIU_MM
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
            STRUCT(
                sai_cgi_ecgi AS sai_cgi_ecgi,
                layer3id AS layer3id
            ),
            STRUCT(proc_starttime, proc_starttime_msec)
        ) AS location
    FROM ps.detail_cdr_s1mme_20787
    WHERE msisdn IS NOT NULL AND msisdn <> ''
    GROUP BY msisdn
) s1mme
  ON substr(fup.SubscriberIdentifier, 4) = s1mme.msisdn
LEFT JOIN (
    SELECT
        msisdn,
        MAX_BY(
            STRUCT(
                sai_cgi_ecgi AS sai_cgi_ecgi,
                layer3id AS layer3id
            ),
            STRUCT(proc_starttime, proc_starttime_msec)
        ) AS location
    FROM ps.detail_cdr_gbiups_20787
    WHERE msisdn IS NOT NULL AND msisdn <> ''
    GROUP BY msisdn
) gbiups
  ON fup.msisdn = gbiups.msisdn
LEFT JOIN (
    SELECT
        msisdn,
        MAX_BY(
            STRUCT(
                layer3id AS layer3id
            ),
            STRUCT(starttime, millisec)
        ) AS location
    FROM cs.tdr_aiu_mm_20787
    WHERE msisdn IS NOT NULL AND msisdn <> ''
    GROUP BY msisdn
) aiu
  ON fup.msisdn = aiu.msisdn
LEFT JOIN (
    SELECT
        CGISAI,
        MAX(Layer3Name) AS Layer3Name
    FROM nethouse.dim_loc_cgisai
    GROUP BY CGISAI
) dim
  ON COALESCE(
       s1mme.location.sai_cgi_ecgi,
       gbiups.location.sai_cgi_ecgi,
       aiu.location.sai_cgi_ecgi
     ) = dim.CGISAI
GROUP BY COALESCE(NULLIF(dim.Layer3Name, ''), 'Unknown Area')
ORDER BY throttled_user_cnt DESC
LIMIT 100;
