#!/bin/sh
# usage: scripts/autosim.sh [runs] ["id id"]   Runs every program in autosim/programs.json, or only these, and scores the runs, one process per program.
set -e
cd "$(dirname "$0")/.."
runs=${1:-200}
npx vite build --ssr scripts/fieldfor.ts --outDir node_modules/.autosim --logLevel error
node node_modules/.autosim/fieldfor.js
npx vite build --ssr scripts/report.ts --outDir node_modules/.autosim --logLevel error
node scripts/autosim.mjs --compile
for id in ${2:-gobilda park partner side square}; do
  (node scripts/autosim.mjs "$id" --runs="$runs" --compiled && node node_modules/.autosim/report.js "$id") &
done
wait
[ -n "$2" ] || node node_modules/.autosim/report.js duo # needs fresh runs of both programs
