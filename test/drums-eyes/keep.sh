#!/bin/sh
# Runs a long job and starts it again when it dies before writing "done". sh keep.sh <log> <command…>
# A job that goes quiet is left alone: the build machine pauses everything while its owner is playing.
log=$1; shift; n=0
while [ $n -lt 8 ]; do n=$((n+1)); echo "[keep] start $n $(date +%T)" >> "$log"; "$@" >> "$log" 2>&1; c=$?; tail -1 "$log" | grep -q '^done' && exit 0; echo "[keep] ended with $c $(date +%T)" >> "$log"; sleep 5; done
