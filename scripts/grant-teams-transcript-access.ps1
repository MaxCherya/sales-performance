# Grant the "SalesDashboardApp" Teams Application Access Policy to every
# enabled user in the tenant. Re-run this after onboarding new sales reps —
# the -Global grant we set up initially doesn't reliably propagate to
# individual users, so this per-user assignment is the safe belt-and-braces.
#
# Prereqs:
#   - PowerShell 7 (pwsh) — Windows/mac/linux
#   - MicrosoftTeams module: `Install-Module MicrosoftTeams -Scope CurrentUser`
#   - You must be signed in with a Teams Administrator (or higher) role
#
# Usage:
#   pwsh scripts/grant-teams-transcript-access.ps1
#     → uses defaults below (SalesDashboardApp policy, Vita tenant)
#
#   pwsh scripts/grant-teams-transcript-access.ps1 -TenantId <id> -PolicyName <name>
#     → override tenant / policy name if you're running against another env

[CmdletBinding()]
param(
  [string]$TenantId    = 'd77ff25a-f5a0-41f8-95fd-63f7d5f46b60',
  [string]$PolicyName  = 'SalesDashboardApp',
  [switch]$WhatIf
)

$ErrorActionPreference = 'Stop'

Write-Host "▶ importing MicrosoftTeams module…"
Import-Module MicrosoftTeams -ErrorAction Stop | Out-Null

Write-Host "▶ signing in (device-code flow will print a URL + code)…"
Connect-MicrosoftTeams -TenantId $TenantId -UseDeviceAuthentication -ErrorAction Stop | Out-Null
Write-Host "  ✓ connected"

Write-Host "▶ verifying policy '$PolicyName' exists…"
$policy = Get-CsApplicationAccessPolicy -Identity $PolicyName -ErrorAction SilentlyContinue
if (-not $policy) {
  Write-Error "Policy '$PolicyName' not found. Create it first with New-CsApplicationAccessPolicy."
  exit 1
}
Write-Host "  ✓ policy AppIds: $($policy.AppIds -join ', ')"

Write-Host "▶ enumerating enabled Teams users…"
$users = Get-CsOnlineUser -ResultSize 9999 |
  Where-Object { $_.AccountEnabled -eq $true } |
  Select-Object -ExpandProperty UserPrincipalName
Write-Host "  ✓ found $($users.Count) enabled user(s)"

if ($WhatIf) {
  Write-Host "▶ -WhatIf specified — not queuing grant. Would have granted '$PolicyName' to:"
  $users | ForEach-Object { Write-Host "    $_" }
  exit 0
}

Write-Host "▶ queuing batch grant of '$PolicyName'…"
$opId = New-CsBatchPolicyAssignmentOperation `
  -PolicyType ApplicationAccessPolicy `
  -PolicyName $PolicyName `
  -Identity $users `
  -OperationName "SalesDashboard grant ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
Write-Host "  ✓ operation id: $opId"

Write-Host "▶ waiting for operation to complete (polls every 10s)…"
$maxWaitSec = 900
$elapsed = 0
while ($elapsed -lt $maxWaitSec) {
  Start-Sleep -Seconds 10
  $elapsed += 10
  $op = Get-CsBatchPolicyAssignmentOperation -OperationId $opId
  Write-Host "  … status=$($op.OverallStatus)  completed=$($op.CompletedCount)/$($op.UserCount)  errors=$($op.ErrorCount)"
  if ($op.OverallStatus -in @('Completed', 'CompletedWithErrors', 'Failed')) { break }
}

Write-Host ""
if ($op.OverallStatus -eq 'Completed') {
  Write-Host "✓ SUCCESS — granted '$PolicyName' to all $($op.UserCount) users."
} elseif ($op.OverallStatus -eq 'CompletedWithErrors') {
  Write-Host "⚠ COMPLETED WITH ERRORS — $($op.CompletedCount) succeeded, $($op.ErrorCount) failed."
  Write-Host "   Inspect: Get-CsBatchPolicyAssignmentOperation -OperationId $opId | Select-Object -ExpandProperty UserState"
} elseif ($op.OverallStatus -eq 'Failed') {
  Write-Error "✗ FAILED — see: Get-CsBatchPolicyAssignmentOperation -OperationId $opId"
  exit 1
} else {
  Write-Host "⏱ TIMED OUT after $maxWaitSec s — operation still running."
  Write-Host "   Check later: Get-CsBatchPolicyAssignmentOperation -OperationId $opId"
}

Write-Host ""
Write-Host "Note: even after this reports success, individual user propagation"
Write-Host "can take a few more minutes on the Teams backend before transcript"
Write-Host "calls stop returning 403 with '3003: User does not have access'."
