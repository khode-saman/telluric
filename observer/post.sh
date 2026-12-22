#!/usr/bin/env bash
# Post recent roots that are not on-chain yet. Needs RPC_URL, LEDGER_ADDRESS, REPORTER_KEY.
set -euo pipefail
cd "$(dirname "$0")/.."
find data/days -name '*.json' | sort | tail -n 7 | while read -r f; do
  read -r day root < <(python3 -c 'import json,sys; r=json.load(open(sys.argv[1])); print(r["day"], r["root"])' "$f")
  current=$(cast call "$LEDGER_ADDRESS" 'entries(uint32)(bytes32,uint64)' "$day" --rpc-url "$RPC_URL" | head -n 1)
  if [[ "$current" =~ ^0x0+$ ]]; then
    cast send "$LEDGER_ADDRESS" 'post(uint32,bytes32)' "$day" "$root" \
      --rpc-url "$RPC_URL" --private-key "$REPORTER_KEY" > /dev/null
    echo "posted day $day"
  fi
done
