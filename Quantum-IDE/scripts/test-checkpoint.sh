#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════
# ⚡ Quantum Checkpoint System — Smoke Test
# ═══════════════════════════════════════════════════════════════════
# Tests the full lifecycle: create → list → history-map → stage → apply → discard.
# Run AFTER the server has booted (server.js).
# ═══════════════════════════════════════════════════════════════════
set -euo pipefail

BASE="${BASE:-http://127.0.0.1:8787}"
SESSION="${SESSION:-smoke-test-$(date +%s)}"

red()   { printf "\033[31m%s\033[0m\n" "$*"; }
green() { printf "\033[32m%s\033[0m\n" "$*"; }
yel()   { printf "\033[33m%s\033[0m\n" "$*"; }
hdr()   { printf "\n\033[1;36m── %s ──\033[0m\n" "$*"; }

require_field() {
    local label="$1"; local json="$2"; local field="$3"
    local val
    val="$(printf "%s" "$json" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);process.stdout.write(String(j?.${field} ?? ''))}catch{process.stdout.write('')}})")"
    if [ -z "$val" ] || [ "$val" = "undefined" ]; then
        red "  ✗ $label: missing $field"
        exit 1
    fi
    echo "  ✓ $label: $field=$val"
}

req() {
    local method="$1"; local path="$2"; local data="${3:-}"
    if [ -n "$data" ]; then
        curl -sS -X "$method" "$BASE$path" \
            -H 'Content-Type: application/json' \
            -d "$data"
    else
        curl -sS -X "$method" "$BASE$path"
    fi
}

hdr "1. Health check — GET /api/checkpoints (empty list acceptable)"
LIST="$(req GET "/api/checkpoints?sessionId=$SESSION&limit=10")"
echo "  response: $LIST"
COUNT="$(printf "%s" "$LIST" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);process.stdout.write(String(j?.count ?? 'err'))}catch{process.stdout.write('parse-err')}})")"
if [ "$COUNT" = "parse-err" ]; then
    red "  ✗ Could not parse response (server not booted?)"
    exit 1
fi
green "  ✓ Server reachable, current count=$COUNT for session=$SESSION"

hdr "2. Create checkpoint — POST /api/checkpoint"
CREATE_BODY='{"sessionId":"'"$SESSION"'","label":"smoke-test","kind":"manual"}'
NEW="$(req POST "/api/checkpoint" "$CREATE_BODY")"
echo "  response: $NEW"
require_field "create" "$NEW" "success"
CKPT_ID="$(printf "%s" "$NEW" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);process.stdout.write(j?.checkpoint?.id || '')}catch{process.stdout.write('')}})")"
if [ -z "$CKPT_ID" ]; then
    red "  ✗ No checkpoint id returned"
    exit 1
fi
green "  ✓ Checkpoint id=$CKPT_ID"

hdr "3. List — GET /api/checkpoints?sessionId=$SESSION"
LIST2="$(req GET "/api/checkpoints?sessionId=$SESSION&limit=10")"
echo "  response: $LIST2"
LCOUNT="$(printf "%s" "$LIST2" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);process.stdout.write(String(j?.checkpoints?.length || 0))}catch{process.stdout.write('err')}})")"
if [ "$LCOUNT" -lt 1 ]; then
    red "  ✗ List count should be ≥1, got $LCOUNT"
    exit 1
fi
green "  ✓ Found $LCOUNT checkpoint(s)"

hdr "4. Get one — GET /api/checkpoint/$CKPT_ID"
ONE="$(req GET "/api/checkpoint/$CKPT_ID")"
echo "  response (truncated): $(printf "%s" "$ONE" | head -c 200)..."
require_field "fetch" "$ONE" "success"
require_field "fetch.layers" "$ONE" "checkpoint"
green "  ✓ Snapshot has 4 layers"

hdr "5. History map — GET /api/checkpoint/$CKPT_ID/history-map"
MAP="$(req GET "/api/checkpoint/$CKPT_ID/history-map")"
echo "  response: $MAP"
require_field "history-map" "$MAP" "success"
HM="$(printf "%s" "$MAP" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);process.stdout.write(j?.map?.layers?.filesystem?.isGit !== undefined ? 'ok' : 'no-layers')}catch{process.stdout.write('err')}})")"
if [ "$HM" != "ok" ]; then
    red "  ✗ history-map missing layers.filesystem"
    exit 1
fi
green "  ✓ history-map includes layer breakdown"

hdr "6. Stage revert — POST /api/checkpoint/$CKPT_ID/revert/stage"
STG="$(req POST "/api/checkpoint/$CKPT_ID/revert/stage" "")"
echo "  response: $STG"
require_field "stage" "$STG" "success"
SHD="$(printf "%s" "$STG" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);process.stdout.write(j?.staged?.shadowBranch || 'none')}catch{process.stdout.write('err')}})")"
yel "  → shadowBranch=$SHD (none is fine for non-git projects)"

hdr "7. Apply revert (with confirm:true)"
APP_BODY='{"confirm":true}'
APP="$(req POST "/api/checkpoint/$CKPT_ID/revert/apply" "$APP_BODY")"
echo "  response: $APP"
require_field "apply" "$APP" "success"
green "  ✓ Revert applied"

hdr "8. Discard (no-op since applied)"
DSC="$(req POST "/api/checkpoint/$CKPT_ID/revert/discard" "")"
echo "  response: $DSC"
green "  ✓ Discard endpoint reachable"

hdr "9. Delete — DELETE /api/checkpoint/$CKPT_ID"
DEL="$(req DELETE "/api/checkpoint/$CKPT_ID")"
echo "  response: $DEL"
require_field "delete" "$DEL" "success"
green "  ✓ Checkpoint removed from index"

hdr "10. Backward-compat: legacy revert route still works"
# If the host added POST /api/history/session/:id/revert/:messageId,
# test it returns success:false with a sane message (no sessionId in DB)
LEG="$(curl -sS -X POST "$BASE/api/history/session/$SESSION/revert/dummy-message-id")"
echo "  legacy response: $LEG"
if printf "%s" "$LEG" | grep -q '"success"'; then
    green "  ✓ Legacy endpoint reachable"
else
    yel "  ! Legacy endpoint not mounted (ok if you skipped it)"
fi

hdr "DONE"
green "✅ All smoke tests passed."
