#!/usr/bin/env bash
# Post recent roots that are not on-chain yet. Needs REPORTER_KEY; the address comes from site/contracts.json.
set -euo pipefail
cd "$(dirname "$0")/.."
RPC_URL=${RPC_URL:-https://mainnet.base.org}
LEDGER_ADDRESS=$(python3 -c 'import json; print(json.load(open("site/contracts.json"))["addresses"]["TelluricLedger"])')
if [[ -z "$LEDGER_ADDRESS" ]]; then echo "The ledger is not deployed yet."; exit 0; fi
if [[ -z "${REPORTER_KEY:-}" ]]; then echo "::warning::REPORTER_KEY is not set, so nothing is posted on-chain."; exit 0; fi

# ERC-8021 attribution: code, its length, schema 0, marker. Contracts ignore the extra bytes.
suffix=$(python3 -c '
import json
code = json.load(open("site/base.json"))["builderCode"].encode()
print((code + bytes([len(code), 0]) + bytes.fromhex("8021" * 8)).hex() if code else "")')

find data/days -name '*.json' | sort | tail -n 7 | while read -r f; do
  read -r day root < <(python3 -c 'import json,sys; r=json.load(open(sys.argv[1])); print(r["day"], r["root"])' "$f")
  current=$(cast call "$LEDGER_ADDRESS" 'entries(uint32)(bytes32,uint64)' "$day" --rpc-url "$RPC_URL" | head -n 1)
  if [[ "$current" =~ ^0x0+$ ]]; then
    cast send "$LEDGER_ADDRESS" "$(cast calldata 'post(uint32,bytes32)' "$day" "$root")$suffix" \
      --rpc-url "$RPC_URL" --private-key "$REPORTER_KEY" > /dev/null
    echo "posted day $day"
  fi
done
