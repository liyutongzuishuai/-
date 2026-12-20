#!/system/bin/sh
while :; do
  for p in $(pidof input); do
    pp=$(awk '{print $4}' /proc/$p/stat)
    echo "input PID=$p PPID=$pp parent=$(cat /proc/$pp/comm 2>/dev/null) ppcmd=$(tr '\0' ' ' < /proc/$pp/cmdline 2>/dev/null)"
  done
done
