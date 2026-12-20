#!/bin/sh
# Detach a USB interface from qcserial/option so libusb (EDL tooling) can claim it.
# Arg $1: interface name, e.g. 1-3:1.0
for drv in qcserial option; do
  d=/sys/bus/usb/drivers/$drv
  [ -e "$d/$1" ] && [ -w "$d/unbind" ] && printf '%s' "$1" > "$d/unbind" 2>/dev/null
done
exit 0
