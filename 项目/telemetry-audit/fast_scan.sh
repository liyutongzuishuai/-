#!/bin/bash
APK="$1"; NAME="$2"
WORK=$(mktemp -d)
unzip -p "$APK" 'classes*.dex' > "$WORK/all.dex" 2>/dev/null
SIZE=$(du -h "$WORK/all.dex" 2>/dev/null | cut -f1)
echo "### $NAME (dex=$SIZE)"
declare -A P=(
 [友盟统计]="com/umeng/analytics" [TalkingData]="com/tendcloud" [腾讯Bugly]="com/tencent/bugly"
 [Firebase]="com/google/firebase/analytics" [AppsFlyer]="com/appsflyer" [Adjust]="com/adjust/sdk"
 [Sentry]="io/sentry" [GrowingIO]="com/growingio" [Mixpanel]="com/mixpanel" [神策]="cn/sensorsdata"
 [极光推送]="cn/jiguang" [个推]="com/igexin" [华为分析]="com/huawei/hianalytics"
 [字节AppLog]="com/bytedance/applog" [字节广告]="com/bytedance/sdk/openads" [阿里ACCS]="com/taobao/accs"
 [小米推送]="com/xiaomi/mipush" [OPPO推送]="com/heytap/msp" [vivo推送]="com/vivo/push"
 [华为推送]="com/huawei/hms/push" [百度统计]="com/baidu/mobstat" [腾讯MTA]="com/tencent/stat"
 [火山引擎]="com/volcengine" [快手统计]="com/kwai" [融云]="io/rong" [腾讯IM]="com/tencent/imsdk"
 [FacebookSDK]="com/facebook/appevents" [GoogleAds]="com/google/android/gms/ads"
)
for k in "${!P[@]}"; do
  if grep -aqF "${P[$k]}" "$WORK/all.dex"; then echo "  [+] $k (${P[$k]})"; fi
done
rm -rf "$WORK"
