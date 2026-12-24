#!/usr/bin/env bash
# Puts the shipped packs and the descriptions behind `summae describe` into a PHP CLI package directory.
#
# Usage: bin/bundle-packs.sh <package-dir>
#
# Used by the split workflow, which publishes the result, and by check-packaging.sh, which tests it —
# one script, so that what is tested is what ships. (The Node package does the same in its build.)
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
target="${1:?usage: bundle-packs.sh <package-dir>}/pack-library"

rm -rf "$target"
cp -R "$root/pack-library" "$target"
# Notes to whoever builds packs in this repository; nothing an installed CLI reads.
rm -f "$target/CLAUDE.md"
cp "$root/testing/testsuite/schema/api-descriptions.json" "$1/api-descriptions.json"
