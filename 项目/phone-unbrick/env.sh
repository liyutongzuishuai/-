#!/bin/bash
# OPPO A5 recovery: select the verified SDM450/OPPO loader only.
unset ROM
export LOADER="/home/lancetfish/Documents/deepseek-harness/default-workspace/phone-unbrick/loaders/0009a0e100000000_2440693284962ae0_fhprg_peek.bin"
export EDLDIR="/home/lancetfish/edl"
export WORK="/home/lancetfish/Documents/deepseek-harness/default-workspace/phone-unbrick"
export PY=python3
edl() { ( cd "$EDLDIR" && "$PY" edl.py --loader="$LOADER" --memory=emmc "$@" ); }
