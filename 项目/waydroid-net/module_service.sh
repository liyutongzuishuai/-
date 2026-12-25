#!/system/bin/sh
# Wait for Android to finish booting before touching routing (max 60s).
i=0
while [ "$(getprop sys.boot_completed)" != "1" ] && [ $i -lt 60 ]; do
    sleep 1
    i=$((i+1))
done
ip tuntap del dev tun9 mode tun 2>/dev/null
ip tuntap add dev tun9 mode tun
ip addr add 10.8.0.1/24 dev tun9
ip link set tun9 up
ip route replace default dev tun9 table 300
ip rule del priority 9000 2>/dev/null
ip rule add uidrange 10148-10148 lookup 300 priority 9000
pkill -f tun2socks 2>/dev/null
nohup /data/local/tmp/tun2socks --device tun9 --proxy socks5://192.168.240.1:1080 --loglevel warn >> /data/local/tmp/t2s.log 2>&1 &
