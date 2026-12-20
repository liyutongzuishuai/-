#!/bin/bash
# adb wrapper: sandbox kills the daemon between calls, so (re)start it every time
adb start-server >/dev/null 2>&1
adb connect 192.168.240.112:5555 >/dev/null 2>&1
for i in 1 2 3 4 5; do
  state=$(adb get-state 2>/dev/null)
  [ "$state" = "device" ] && break
  sleep 1
done
exec adb -s 192.168.240.112:5555 "$@"
