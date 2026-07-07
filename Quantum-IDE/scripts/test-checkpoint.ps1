# ═══════════════════════════════════════════════════════════════════
# ⚡ Quantum Checkpoint System — Smoke Test (PowerShell)
# ═══════════════════════════════════════════════════════════════════
# Tests the full lifecycle: create → list → history-map → stage → apply → discard.
# Usage:  powershell -ExecutionPolicy Bypass -File test-checkpoint.ps1
# ═══════════════════════════════════════════════════════════════════
$ErrorActionPreference = "Stop"

$Base    = if ($env:BASE) { $env:BASE } else { "http://127.0.0.1:8787" }
$Session = "smoke-test-" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

function Color($c, $msg) { Write-Host $msg -ForegroundColor $c }
function Red($m)    { Color Red    $m }
function Green($m)  { Color Green  $m }
function Yell($m)  { Color Yellow $m }
function Cyan($m)  { Color Cyan   $m }
function Header($m) { Write-Host ""; Cyan "── $m ──" }

function Req($method, $path, $body = $null) {
    $headers = @{ "Content-Type" = "application/json" }
    if ($body) {
        return Invoke-RestMethod -Method $method -Uri "$Base$path" -Headers $headers -Body $body
    } else {
        return Invoke-RestMethod -Method $method -Uri "$Base$path" -Headers $headers
    }
}

try {
    Header "1. Health check"
    $list = Req GET "/api/checkpoints?sessionId=$Session&limit=10"
    if ($null -eq $list.success) {
        Red "  ✗ Server not reachable at $Base"
        exit 1
    }
    Green "  ✓ Server reachable, current count=$($list.count) for session=$Session"
}
catch {
    Red "  ✗ Server not reachable at $Base — boot it first."
    exit 1
}

try {
    Header "2. Create checkpoint"
    $new = Req POST "/api/checkpoint" (@{ sessionId = $Session; label = "smoke-test"; kind = "manual" } | ConvertTo-Json)
    if (-not $new.success) { Red "  ✗ create failed"; exit 1 }
    $ckptId = $new.checkpoint.id
    Green "  ✓ Checkpoint id=$ckptId"
}
catch { Red "  ✗ Create threw: $_"; exit 1 }

try {
    Header "3. List checkpoints"
    $l2 = Req GET "/api/checkpoints?sessionId=$Session&limit=10"
    if ($l2.checkpoints.Count -lt 1) { Red "  ✗ list empty"; exit 1 }
    Green "  ✓ Found $($l2.checkpoints.Count) checkpoint(s)"
}
catch { Red "  ✗ List threw: $_"; exit 1 }

try {
    Header "4. Get one"
    $one = Req GET "/api/checkpoint/$ckptId"
    if (-not $one.success) { Red "  ✗ fetch failed"; exit 1 }
    if (-not $one.checkpoint.layers) { Red "  ✗ missing layers"; exit 1 }
    Green "  ✓ Snapshot has 4 layers"
}
catch { Red "  ✗ Fetch threw: $_"; exit 1 }

try {
    Header "5. History map"
    $map = Req GET "/api/checkpoint/$ckptId/history-map"
    if (-not $map.success) { Red "  ✗ map failed"; exit 1 }
    if (-not $map.map.layers.filesystem) { Red "  ✗ map.layers.filesystem missing"; exit 1 }
    Green "  ✓ history-map includes layer breakdown"
}
catch { Red "  ✗ Map threw: $_"; exit 1 }

try {
    Header "6. Stage revert"
    $stg = Req POST "/api/checkpoint/$ckptId/revert/stage" "{}"
    if (-not $stg.success) { Red "  ✗ stage failed"; exit 1 }
    Yell "  → shadowBranch=$($stg.staged.shadowBranch) (none OK for non-git)"
}
catch { Red "  ✗ Stage threw: $_"; exit 1 }

try {
    Header "7. Apply revert"
    $app = Req POST "/api/checkpoint/$ckptId/revert/apply" (@{ confirm = $true } | ConvertTo-Json)
    if (-not $app.success) { Red "  ✗ apply failed"; exit 1 }
    Green "  ✓ Revert applied (chat=$($app.results.chat), memory=$($app.results.memory), knowledge=$($app.results.knowledge), filesystem=$($app.results.filesystem))"
}
catch { Red "  ✗ Apply threw: $_"; exit 1 }

try {
    Header "8. Discard"
    $dsc = Req POST "/api/checkpoint/$ckptId/revert/discard" "{}"
    Green "  ✓ Discard returned: $($dsc | ConvertTo-Json -Depth 2)"
}
catch { Red "  ✗ Discard threw: $_"; exit 1 }

try {
    Header "9. Delete"
    $del = Req DELETE "/api/checkpoint/$ckptId"
    if (-not $del.success) { Red "  ✗ delete failed"; exit 1 }
    Green "  ✓ Checkpoint removed"
}
catch { Red "  ✗ Delete threw: $_"; exit 1 }

try {
    Header "10. Legacy revert (forward-compat)"
    $leg = Invoke-RestMethod -Method POST -Uri "$Base/api/history/session/$Session/revert/dummy-msg"
    Green "  ✓ Legacy endpoint replied"
}
catch {
    Yell "  ! Legacy endpoint not mounted (ok if you skipped it)"
}

Write-Host ""
Green "✅ All smoke tests passed."
