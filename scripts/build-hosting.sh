#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
npm --prefix "$root/spark-web" run build
npm --prefix "$root/frontend" run build:original
mkdir -p "$root/spark-web/dist/original"
cp -R "$root/frontend/dist-original/." "$root/spark-web/dist/original/"
