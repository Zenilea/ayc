#!/bin/zsh
cd /tmp/ayc-codex/r7
# usage: relaunch.sh name fixfile donefile
./fix-run.sh $1 $2 > $3.tmp 2>&1; mv $3.tmp $3
