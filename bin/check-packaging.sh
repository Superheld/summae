#!/usr/bin/env bash
# Installs the packages the way a user does — packed, into an empty directory — and uses them.
#
# Usage: bin/check-packaging.sh node|php
#
# Every other test runs against the source tree, where a file outside the package is as good as one
# inside it. That is how `init --pack de` worked in every test and failed for everybody who had
# installed the CLI (IMPL-063). Needs the network: the third-party dependencies are real ones.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

fail() { echo "✗ $*" >&2; exit 1; }

# The one round every check runs: a pack, a posting, a figure.
use_cli() {
  local summae="$1" books="$work/books" out
  mkdir "$books"

  for pack in de us default; do
    mkdir "$work/$pack"
    "$summae" init --dir "$work/$pack" --name Packed --pack "$pack" >/dev/null \
      || fail "init --pack $pack does not work in the installed package"
  done

  "$summae" init --dir "$books" --name Packed --pack de --first-fiscal-year 2026 >/dev/null
  "$summae" op postVoucher --dir "$books" --input '{
    "voucher": {"voucherNumber": "1", "voucherDate": "2026-01-02"},
    "entryDate": "2026-01-02", "text": "Packed",
    "lines": [
      {"account": "1200", "side": "debit", "money": {"amount": "10.00", "currency": "EUR"}},
      {"account": "4000", "side": "credit", "money": {"amount": "10.00", "currency": "EUR"}}
    ]}' >/dev/null || fail 'posting does not work in the installed package'

  out="$("$summae" report trialBalance --dir "$books" --params '{"fiscalYear": 2026}')"
  grep -q '"10.00"' <<<"$out" || fail "unexpected trial balance: $out"

  "$summae" list | grep -q '"postVoucher"' || fail 'summae list does not work in the installed package'
  "$summae" describe postVoucher | grep -q '"voucher.voucherDate"' \
    || fail 'summae describe does not work in the installed package'

  mkdir "$work/unknown"
  out="$("$summae" init --dir "$work/unknown" --name Packed --pack nowhere 2>&1)" && fail 'an unknown pack was accepted'
  grep -q 'E_INPUT_INVALID' <<<"$out" || fail "an unknown pack answers: $out"
}

case "${1:-}" in
  node)
    cd "$root/implementations/node"
    pnpm -r build >/dev/null
    mkdir "$work/tarballs"
    for package in core knex cli mcp; do
      (cd "packages/$package" && pnpm pack --pack-destination "$work/tarballs" >/dev/null)
    done
    mkdir "$work/app" && cd "$work/app"
    npm init -y >/dev/null
    # All at once, so that npm takes our tarballs and not the published versions.
    npm install --no-audit --no-fund --silent "$work"/tarballs/*.tgz
    # Both module systems the packages declare, because the bundler builds each separately.
    for package in core knex cli mcp; do
      node -e "require('@superheld/summae-$package')" || fail "summae-$package cannot be required"
      node --input-type=module -e "await import('@superheld/summae-$package')" \
        || fail "summae-$package cannot be imported"
    done
    use_cli "$work/app/node_modules/.bin/summae"

    # Over stdio, as an MCP client talks to it. The pause keeps stdin open until the answer is there.
    out="$( (cat <<'JSON'
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"check","version":"1"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"trialBalance","arguments":{"fiscalYear":2026}}}
JSON
    sleep 3) | "$work/app/node_modules/.bin/summae-mcp" --dir "$work/books")"
    grep -q '10\.00' <<<"$out" || fail "the installed MCP server answers: $out"
    ;;

  php)
    for package in core laravel cli; do
      cp -R "$root/implementations/php/packages/$package" "$work/$package"
    done
    "$root/bin/bundle-packs.sh" "$work/cli"
    mkdir "$work/app" && cd "$work/app"
    cat > composer.json <<JSON
{
  "repositories": [
    {"type": "path", "url": "$work/core",    "options": {"symlink": false, "versions": {"superheld/summae-core": "99.0.0"}}},
    {"type": "path", "url": "$work/laravel", "options": {"symlink": false, "versions": {"superheld/summae-laravel": "99.0.0"}}},
    {"type": "path", "url": "$work/cli",     "options": {"symlink": false, "versions": {"superheld/summae-cli": "99.0.0"}}}
  ],
  "require": {"superheld/summae-cli": "99.0.0"}
}
JSON
    composer install --no-interaction --no-progress --quiet
    use_cli "$work/app/vendor/bin/summae"
    ;;

  *) fail 'usage: check-packaging.sh node|php' ;;
esac

echo "✓ the installed $1 CLI resolves every shipped pack, posts and reports"
