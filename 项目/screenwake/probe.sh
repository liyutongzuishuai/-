#!/system/bin/sh
up=$(cut -d' ' -f1 /proc/uptime)
echo "device_uptime=${up}s"
echo "--- adbd ---"
ap=$(pidof adbd)
echo "adbd_pid=$ap"
echo "--- adbd 的子进程（电脑端 adb shell 会话） ---"
ps -A -o PID,PPID,USER,NAME | awk -v a="$ap" '$2==a {print}'
echo "--- 所有常驻 sh 进程及其存活时长 ---"
for p in $(pidof sh); do
  st=$(awk '{print $22}' /proc/$p/stat 2>/dev/null)
  pp=$(awk '{print $4}' /proc/$p/stat 2>/dev/null)
  age=$(( ${up%.*} - ${st:-0}/100 ))
  echo "sh PID=$p PPID=$pp parent=$(cat /proc/$pp/comm 2>/dev/null) age=${age}s cmd=$(tr '\0' ' ' < /proc/$p/cmdline 2>/dev/null)"
done
