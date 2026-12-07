#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
rpc="${SOLANA_RPC_URL:-https://api.devnet.solana.com}"
program=$(node -p "require('./app/src/lib/brute-idl.json').address")
if [[ "$(solana genesis-hash --url "$rpc")" != "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG" ]]; then
  echo "Expected Solana devnet." >&2
  exit 1
fi
signer_args=()
if [[ -n "${BRUTE_UPGRADE_AUTHORITY_KEYPAIR:-}" ]]; then
  signer_args=(--keypair "$BRUTE_UPGRADE_AUTHORITY_KEYPAIR")
fi
address=$(solana address ${signer_args[@]+"${signer_args[@]}"})
mode="${1:---check}"
case "$mode" in
  --initial)
    keys="${BRUTE_DEVNET_KEY_DIR:?Set the directory containing the new program signer.}"
    program_signer="$keys/program.json"
    [[ "$(solana-keygen pubkey "$program_signer")" == "$program" ]] || { echo "Program signer differs from the IDL." >&2; exit 1; }
    ;;
  --check|--upgrade)
    program_signer="$program"
    authority=$(solana program show "$program" --url "$rpc" --output json | node -pe "JSON.parse(require('fs').readFileSync(0)).authority")
    if [[ "$address" != "$authority" ]]; then
      echo "Program $program requires $authority. Selected signer is $address." >&2
      exit 1
    fi
    if [[ "$mode" == "--check" ]]; then
      echo "Verified devnet program $program and authority $address."
      exit 0
    fi
    ;;
  *)
    echo "Use --initial, --check or --upgrade." >&2
    exit 2
    ;;
esac
cargo build-sbf --arch v3 --tools-version "${SBF_TOOLS_VERSION:-v1.57}" --manifest-path programs/brute-perps/Cargo.toml
buffer="${BRUTE_DEVNET_KEY_DIR:?Set a private deployment key directory.}/deploy-buffer.json"
if [[ ! -f "$buffer" ]]; then
  (umask 077 && solana-keygen new --silent --no-bip39-passphrase --outfile "$buffer" >/dev/null)
fi
solana program deploy --url "$rpc" ${signer_args[@]+"${signer_args[@]}"} --use-rpc --buffer "$buffer" --program-id "$program_signer" target/deploy/brute_perps.so
solana program show "$program" --url "$rpc"
