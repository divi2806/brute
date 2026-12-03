#!/usr/bin/env bash
set -euo pipefail

command -v solana >/dev/null || {
  echo "solana CLI is required. Install from https://docs.anza.xyz/cli/install" >&2
  exit 1
}
command -v spl-token >/dev/null || {
  echo "spl-token CLI is required. Install with: cargo install spl-token-cli" >&2
  exit 1
}

RPC="${SOLANA_RPC_URL:-https://api.devnet.solana.com}"
[[ "$(solana genesis-hash --url "$RPC")" == "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG" ]]
[[ "${1:-}" == "--create-new-mint" ]] || { echo "Use --create-new-mint for a fresh isolated deployment." >&2; exit 2; }
solana airdrop 2 --url "$RPC" || true

MINT_AUTHORITY="${BRUTE_MINT_AUTHORITY_KEYPAIR:-$HOME/.config/solana/id.json}"
MINT=$(spl-token --url "$RPC" create-token --decimals 6 --mint-authority "$MINT_AUTHORITY" | awk '/Creating token/ {print $3}')
ATA=$(spl-token --url "$RPC" create-account "$MINT" | awk '/Creating account/ {print $3}')
spl-token --url "$RPC" mint "$MINT" 1000000 "$ATA" --mint-authority "$MINT_AUTHORITY"

echo "BRUTE mint: $MINT"
echo "Your BRUTE token account: $ATA"
echo
echo "Add this to app/.env.local:"
echo "NEXT_PUBLIC_SOLANA_RPC_URL=https://api.devnet.solana.com"
echo "NEXT_PUBLIC_BRUTE_MINT=$MINT"
echo "BRUTE_MINT=$MINT"
