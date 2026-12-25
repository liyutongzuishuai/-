#!/bin/bash
# $1 = local apk path
APK="$1"
TMP=$(mktemp -d)
unzip -q -o "$APK" 'classes*.dex' 'assets/*' -d "$TMP" 2>/dev/null
FOUND=()
add(){ grep -q . ; }
SIGS=(
"umeng|友盟统计|com/umeng/analytics|com/umeng/commonsdk"
"tendcloud|TalkingData|com/tendcloud"
"bugly|腾讯Bugly|com/tencent/bugly"
"firebase|Firebase Analytics|com/google/firebase/analytics"
"appsflyer|AppsFlyer|appsflyer"
"adjust|Adjust|com/adjust/sdk"
"sentry|Sentry|io/sentry"
"growingio|增长引擎|com/growingio"
"mixpanel|Mixpanel|com/mixpanel"
"countly|Countly|com/countly"
"matomo|Matomo|org/matomo"
"branch|Branch|io/branch"
"sensorsdata|神策数据|cn/sensorsdata|com/sensorsdata"
"jpush|极光推送|cn/jiguang"
"igexin|个推|com/igexin"
"hianalytics|华为分析HiAnalytics|com/huawei/hms/analytics|com/huawei/hianalytics"
"applog|字节埋点AppLog|com/bytedance/applog"
"openads|字节广告SDK|com/bytedance/sdk/openads"
"accs|阿里移动安全|com/taobao/accs"
"umeng_track|友盟埋点|com/umeng/track"
"dcloud|DCloud统计|io/dcloud/feature/statistics"
"getui|个推SDK|com/igexin/sdk"
"xiaomi_push|小米推送|com/xiaomi/mipush"
"oppo_push|OPPO推送|com/heytap/msp"
"vivo_push|vivo推送|com/vivo/push"
"huawei_push|华为推送|com/huawei/hms/push"
"tencent_ta|腾讯统计MTA|com/tencent/stat"
"baidu_mtj|百度统计|com/baidu/mobstat"
"agora|声网|io/agora"
"volc|火山引擎|com/volcengine"
"kmstat|快手统计|com/kwai"
)
for sig in "${SIGS[@]}"; do
  pat="${sig#*|*}"; pat="${sig##*|}"
  name=$(echo "$sig" | cut -d'|' -f1)
  label=$(echo "$sig" | cut -d'|' -f2)
  # use last field as pattern
  pat=$(echo "$sig" | awk -F'|' '{print $NF}')
  if strings "$TMP"/classes*.dex 2>/dev/null | grep -qF "$pat"; then
    echo "  [+] $label ($pat)"
  fi
done
# assets 里的埋点配置
if [ -d "$TMP/assets" ]; then
  hit=$(grep -rliE 'applog|analytics|tracking|report_url|upload_url' "$TMP/assets" 2>/dev/null | head -5)
  [ -n "$hit" ] && echo "  [assets] $(echo "$hit" | tr '\n' ' ')"
fi
rm -rf "$TMP"
