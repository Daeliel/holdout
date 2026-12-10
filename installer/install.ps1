# The Holdout installer for Windows
# Sets up a local AI you own: an engine (LM Studio or Ollama), the Pi agent, The Holdout's
# skills and a first model that fits this computer. Nothing is installed without a yes.
#
#   install-windows.bat              install or repair
#   install-windows.bat -DryRun      show every step without changing anything
#   install-windows.bat -Uninstall   remove what this installer added (never your models)
#
# MIT License, (c) 2026 Jurica Dujmovic. https://github.com/Daeliel/holdout

param([switch]$DryRun, [switch]$Uninstall)

$ErrorActionPreference = 'Continue'
$InstallerVersion = '0.9.0'
$Repo = 'https://github.com/Daeliel/holdout'
$Issues = 'https://github.com/Daeliel/holdout/issues/new?template=skill-problem.md'
# Installs from before the rename keep using ~/.the-keep if it is already there.
$KeepHome = Join-Path $HOME '.holdout'
if (-not (Test-Path $KeepHome) -and (Test-Path (Join-Path $HOME '.the-keep'))) { $KeepHome = Join-Path $HOME '.the-keep' }
$RecordFile = Join-Path $KeepHome 'installed.json'
$PiDir = Join-Path $HOME '.pi\agent'
$RepoRoot = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force -Path $KeepHome | Out-Null
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogFile = Join-Path $KeepHome "install-$Stamp.log"
try { Start-Transcript -Path $LogFile -Append | Out-Null } catch { }

# ---------------------------------------------------------------- helpers
function Say([string]$t = '') { Write-Host $t }
function Head([string]$t) { Write-Host ''; Write-Host "== $t ==" -ForegroundColor Cyan }
function Good([string]$t) { Write-Host "  [ok] $t" -ForegroundColor Green }
function Bad([string]$t) { Write-Host "  [!!] $t" -ForegroundColor Yellow }
function Info([string]$t) { Write-Host "  $t" }

function Ask([string]$q, [bool]$default = $true) {
  $hint = if ($default) { '[Y/n]' } else { '[y/N]' }
  while ($true) {
    $a = Read-Host "$q $hint"
    if ([string]::IsNullOrWhiteSpace($a)) { return $default }
    if ($a -match '^(y|yes|d|da)$') { return $true }
    if ($a -match '^(n|no|ne)$') { return $false }
    Say '  Please answer y or n.'
  }
}
function AskText([string]$q, [string]$default) {
  $a = Read-Host "$q [$default]"
  if ([string]::IsNullOrWhiteSpace($a)) { return $default }
  return $a.Trim().Trim('"')
}

# Every change goes through Act, so -DryRun shows it instead of doing it.
function Act([string]$what, [scriptblock]$do) {
  if ($DryRun) { Write-Host "  [dry run] would $what" -ForegroundColor DarkGray; return $true }
  Info "$what..."
  try { & $do; return $true } catch { Bad "$what failed: $($_.Exception.Message)"; return $false }
}

function EngineName($e) { if ($e -eq 'lmstudio') { 'LM Studio' } elseif ($e -eq 'ollama') { 'Ollama' } else { 'your engine' } }
function Num($x) { [string]::Format([Globalization.CultureInfo]::InvariantCulture, '{0}', $x) }
function Has([string]$cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function SamePath([string]$a, [string]$b) {
  if ($a -eq 'none' -or $b -eq 'none') { return $a -eq $b }
  try { return [IO.Path]::GetFullPath($a).TrimEnd('\') -eq [IO.Path]::GetFullPath($b).TrimEnd('\') } catch { return $a -eq $b }
}
function FirstLine($x) { if ($null -eq $x) { return '' }; return (($x | Out-String).Trim() -split "`r?`n")[0].Trim() }
function RefreshPath {
  $m = [Environment]::GetEnvironmentVariable('Path', 'Machine'); $u = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$m;$u;$env:LOCALAPPDATA\Microsoft\WindowsApps;$env:APPDATA\npm;$HOME\.lmstudio\bin;$HOME\.cache\lm-studio\bin"
}

$Record = @{ version = $InstallerVersion; date = (Get-Date -Format 'yyyy-MM-dd'); winget = @(); npm = @(); pi_packages = @(); links = @(); files = @(); backups = @(); ps_modules = @() }
if (Test-Path $RecordFile) {
  try {
    $old = Get-Content $RecordFile -Raw | ConvertFrom-Json
    foreach ($k in 'winget', 'npm', 'pi_packages', 'links', 'files', 'backups', 'ps_modules') { if ($old.$k) { $Record[$k] = @($old.$k) } }
  } catch { }
}
function Remember([string]$kind, $value) { if (-not $DryRun -and ($Record[$kind] -notcontains $value)) { $Record[$kind] += $value } }
function SaveRecord { if (-not $DryRun) { $Record | ConvertTo-Json -Depth 5 | Set-Content -Path $RecordFile -Encoding UTF8 } }

function InstallWithWinget([string]$id, [string]$name) {
  $ok = Act "install $name with winget ($id)" {
    & winget install --id $id -e --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Host
    $listed = & winget list --id $id -e --accept-source-agreements 2>$null | Out-String
    if ($listed -notmatch [regex]::Escape($id)) { throw "winget did not finish installing $name" }
  }
  if ($ok) { Remember 'winget' $id; RefreshPath }
  return $ok
}

function LmsPath {
  foreach ($p in (Join-Path $HOME '.lmstudio\bin\lms.exe'), (Join-Path $HOME '.cache\lm-studio\bin\lms.exe')) { if (Test-Path $p) { return $p } }
  $c = Get-Command lms -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  return $null
}

$script:KeepJs = $null
function FindKeepJs {
  # The copy shipped next to this installer first: Pi's copy can be older and lack commands the installer uses.
  # New installs: skills\models\holdout\scripts\holdout.mjs. Older installs: skills\models\keep\scripts\keep.mjs.
  $c = @((Join-Path $RepoRoot 'skills\models\holdout\scripts\holdout.mjs'),
         (Join-Path $PiDir 'git\github.com\Daeliel\holdout\skills\models\holdout\scripts\holdout.mjs'),
         (Join-Path $PiDir 'git\github.com\Daeliel\holdout\skills\models\keep\scripts\keep.mjs'),
         (Join-Path $PiDir 'git\github.com\Daeliel\the-keep\skills\models\keep\scripts\keep.mjs'))
  foreach ($p in $c) { if (Test-Path $p) { return $p } }
  return $null
}
function Keep([string[]]$a) {
  if (-not $script:KeepJs) { $script:KeepJs = FindKeepJs }
  $lms = LmsPath; if ($lms) { $env:KEEP_LMS = $lms }
  $raw = & node $script:KeepJs @a 2>$null | Out-String
  try { return ($raw | ConvertFrom-Json) } catch { return [pscustomobject]@{ ok = $false; say = "holdout $($a -join ' ') gave no answer: $raw" } }
}
function FollowJob([string]$label) {
  # Prints a line when the job moves on by 5% or more, at most once a minute otherwise.
  $lastPct = -100; $lastState = ''; $lastAt = [datetime]::MinValue
  while ($true) {
    $st = Keep @('status')
    $pct = if ($null -ne $st.percent) { [int]$st.percent } else { -1 }
    $now = Get-Date
    if ($st.state -ne $lastState -or $pct -ge $lastPct + 5 -or ($now - $lastAt).TotalSeconds -ge 60) {
      Info $st.say; $lastPct = $pct; $lastState = $st.state; $lastAt = $now
    }
    if ($st.state -in @('done', 'failed', 'mismatch')) { return $st }
    if ($st.state -ne 'starting' -and -not $st.running) { return $st }
    Start-Sleep -Seconds 15
  }
}

# ---------------------------------------------------------------- uninstall
if ($Uninstall) {
  Head 'Remove what The Holdout installer added'
  if (-not (Test-Path $RecordFile)) { Say 'Nothing to remove: this installer has no record of installing anything here.'; exit 0 }
  Say 'Your kept models are never touched. Only things this installer made are removed (the start file, the guide, links, its Pi settings), and only if you say yes.'
  foreach ($l in $Record.links) { if (Ask "Remove the holdout skill link at $l ?") { Act "remove $l" { cmd /c rmdir "$l" } | Out-Null } }
  foreach ($f in $Record.files) { if ((Test-Path $f) -and (Ask "Remove $f ?")) { Act "remove $f" { Remove-Item -Force $f } | Out-Null } }
  # Take out only what The Holdout added to Pi's settings, so changes made since then survive.
  $mp = Join-Path $PiDir 'models.json'; $sp = Join-Path $PiDir 'settings.json'
  $m = $null; $cur = $null; $mOk = $true; $sOk = $true
  try { if (Test-Path $mp) { $m = Get-Content $mp -Raw -Encoding UTF8 | ConvertFrom-Json } } catch { $mOk = $false }
  try { if (Test-Path $sp) { $cur = Get-Content $sp -Raw -Encoding UTF8 | ConvertFrom-Json } } catch { $sOk = $false }
  $ours = @(); if ($m -and $m.providers) { $ours = @('holdout-lmstudio', 'holdout-ollama', 'keep-lmstudio', 'keep-ollama' | Where-Object { $m.providers.PSObject.Properties[$_] }) }
  $ourDefault = $cur -and ("$($cur.defaultProvider)" -match '^(keep|holdout)-')
  if (-not $mOk -or -not $sOk) {
    $which = @(); if (-not $mOk) { $which += 'models.json' }; if (-not $sOk) { $which += 'settings.json' }
    Bad "Pi's $($which -join ' and ') has comments or other things this script cannot read safely, so it is left as it is."
    if (-not $sOk) { Info "If Pi still points at The Holdout's model, type /model in Pi and choose another one." }
  }
  if (($ours.Count -or $ourDefault) -and (Ask "Remove The Holdout's model from Pi's settings? (anything else in them stays as it is)")) {
    Act "remove The Holdout's entries from Pi's settings" {
      if ($ours.Count) {
        foreach ($n in $ours) { $m.providers.PSObject.Properties.Remove($n) }
        $m | ConvertTo-Json -Depth 10 | Set-Content -Path $mp -Encoding UTF8
      }
      if ($ourDefault) {
        $before = $Record.backups | Where-Object { $_ -like "$sp.keep-backup-*" } | Sort-Object | Select-Object -First 1
        $old = $null
        if ($before -and (Test-Path $before)) { try { $old = Get-Content $before -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $old = $null } }
        # A backup from a repeat run can already hold The Holdout's own default: never put that back.
        $restore = $old -and $old.PSObject.Properties['defaultProvider'] -and ("$($old.defaultProvider)" -notmatch '^(keep|holdout)-')
        foreach ($k in 'defaultProvider', 'defaultModel') {
          if ($restore -and $old.PSObject.Properties[$k]) { $cur | Add-Member -NotePropertyName $k -NotePropertyValue $old.$k -Force }
          elseif ($cur.PSObject.Properties[$k]) { $cur.PSObject.Properties.Remove($k) }
        }
        $cur | ConvertTo-Json -Depth 10 | Set-Content -Path $sp -Encoding UTF8
      }
    } | Out-Null
  }
  foreach ($mod in $Record.ps_modules) {
    if ($mod -eq 'NuGet provider') { Info 'The NuGet package source added for the winget setup stays: other PowerShell tools share it, and it is harmless.'; continue }
    if ((Get-Module -ListAvailable $mod) -and (Ask "Remove the PowerShell module $mod that was added to set up winget? (winget itself stays)" $false)) { Act "remove module $mod" { Uninstall-Module $mod -AllVersions -Force -ErrorAction Stop } | Out-Null }
  }
  foreach ($p in $Record.pi_packages) { if ((Has 'pi') -and (Ask "Remove the Pi package $p ?")) { Act "pi remove $p" { & pi remove $p | Out-Host } | Out-Null } }
  foreach ($n in $Record.npm) { if ((Has 'npm') -and (Ask "Uninstall $n ?")) { Act "npm uninstall -g $n" { & npm uninstall -g $n | Out-Host } | Out-Null } }
  foreach ($w in $Record.winget) { if (Ask "Uninstall $w ? (say no if you use it for other things)" $false) { Act "winget uninstall $w" { & winget uninstall --id $w -e | Out-Host } | Out-Null } }
  if (-not $DryRun -and (Ask 'Delete the installer record too?')) { Remove-Item -Force $RecordFile }
  Say 'Done.'; try { Stop-Transcript | Out-Null } catch { }; exit 0
}

# ---------------------------------------------------------------- 1. hello
# The banner is stored as ASCII so this file stays plain ASCII for Windows PowerShell 5.1:
# # full block, @ dark shade, % medium shade, : light shade, ^ upper half, ~ lower half, - and = lines, * middle dot.
$Sign = @(
  '     ~~~~   ~~~~   ~~~~   ~~~~   ~~~~   ~~~~   ~~~~   ~~~~   ~~~~   ~~~~',
  ' :%@######################################################################@%:',
  '',
  '                       --=======[  t  h  e  ]=======--',
  '',
  '   ##    ##   ~####~   ##        ######~    ~####~   ##    ##  ########',
  '   ##@   ##@ ##^  ^##  ##@       ##   ^##  ##^  ^##  ##@   ##@  @@##@@@@',
  '   ##~~~~##@%##    ##@ ##@%      ##    ##@ ##    ##@ ##@%  ##@%  %##@%%%%',
  '   ##^^^^##@%##    ##@%##@%:     ##    ##@%##    ##@%##@%: ##@%:  ##@%::::',
  '   ##@@@@##@%##~  ~##@%##@%:     ##   ~##@%##~  ~##@%##~%:~##@%:  ##@%:',
  '   ##@%%%##@%:^####^@@%########  ######^@@%:^####^@@%:^####^@@%:  ##@%:',
  '    @@%:::@@%: @@@@@@%%:@@@@@@@@  @@@@@@@%%: @@@@@@%%: @@@@@@%%:   @@%:',
  '     %%:   %%:  %%%%%%:: %%%%%%%%  %%%%%%%::  %%%%%%::  %%%%%%::    %%:',
  '      ::    ::   ::::::   ::::::::  :::::::    ::::::    ::::::      ::',
  '',
  '                     *  Run it  *  Keep it  *  Own it  *',
  '',
  ' :%@######################################################################@%:',
  '     ^^^^   ^^^^   ^^^^   ^^^^   ^^^^   ^^^^   ^^^^   ^^^^   ^^^^   ^^^^'
)
$Glyph = @{ '#' = [char]0x2588; '@' = [char]0x2593; '%' = [char]0x2592; ':' = [char]0x2591; '^' = [char]0x2580; '~' = [char]0x2584; '-' = [char]0x2500; '=' = [char]0x2550; '*' = [char]0x00B7 }
Write-Host ''
foreach ($l in $Sign) {
  if ($l -match 'Own it') { Write-Host ($l.Replace('*', [string][char]0x00B7)) -ForegroundColor White; continue }
  $out = -join ($l.ToCharArray() | ForEach-Object { if ($Glyph.ContainsKey([string]$_)) { $Glyph[[string]$_] } else { $_ } })
  try { Write-Host $out -ForegroundColor Cyan } catch { Write-Host $l -ForegroundColor Cyan }
}
Head "The Holdout installer $InstallerVersion"
Say 'This sets up an AI that runs on your own computer and that nobody can take away:'
Say '  an engine to run models, the Pi agent, The Holdout skills, and a first model sized for this PC.'
Say 'It checks what you already have first, and asks before every install or change.'
Say 'Time: 10 to 60 minutes, mostly the model download. Cost: free. Log file:'
Say "  $LogFile"
if ($DryRun) { Say ''; Write-Host 'DRY RUN: nothing will be installed or changed.' -ForegroundColor Yellow }
if (-not (Ask 'Continue?')) { exit 0 }

# ---------------------------------------------------------------- 2. detect
Head 'Checking this computer'
RefreshPath
$cs = Get-CimInstance Win32_ComputerSystem
$RamGB = [math]::Round($cs.TotalPhysicalMemory / 1GB)
$Gpu = $null; $VramGB = 0
if (Has 'nvidia-smi') {
  $row = FirstLine (& nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits)
  if ($row -match '^(.+),\s*(\d+)') { $Gpu = $Matches[1].Trim(); $VramGB = [math]::Round([int]$Matches[2] / 1024) }
}
if (-not $Gpu) { $Gpu = ((Get-CimInstance Win32_VideoController).Name -join ' + ') }
Info "Memory: $RamGB GB RAM. Graphics: $Gpu$(if ($VramGB) { " with $VramGB GB" } else { '' })"
$Drives = Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Free -gt 0 } | Sort-Object Free -Descending
foreach ($d in $Drives) { Info ("Drive {0}: {1} GB free" -f $d.Name, [math]::Round($d.Free / 1GB)) }

$HaveWinget = Has 'winget'
$NodeVer = if (Has 'node') { FirstLine (& node --version) } else { '' }
$NodeOk = $NodeVer -match '^v(\d+)' -and [int]$Matches[1] -ge 18
$GitOk = Has 'git'
$PiOk = Has 'pi'
$PiList = if ($PiOk) { & pi list 2>$null | Out-String } else { '' }
$KeepPkgOk = $PiList -match 'Daeliel/(holdout|the-keep)'
$KeepSource = @($PiList -split "`r?`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ -match 'Daeliel/(holdout|the-keep)' }) | Select-Object -First 1
$PiClientOk = $PiList -match 'pi-client'
$LmsExe = LmsPath
$LmStudioOk = [bool]$LmsExe -or (Test-Path "$env:LOCALAPPDATA\Programs\LM Studio\LM Studio.exe")
$OllamaOk = Has 'ollama'
$Others = @()
if (Has 'llama-server') { $Others += 'llama.cpp' }
if (Test-Path "$env:LOCALAPPDATA\Programs\Jan") { $Others += 'Jan' }
if (Has 'koboldcpp') { $Others += 'KoboldCpp' }
$Agents = @()
if (Has 'claude') { $Agents += 'Claude Code' }
if (Has 'codex') { $Agents += 'Codex' }
if (Has 'opencode') { $Agents += 'OpenCode' }

$ModelCount = 0
if ($OllamaOk) { $ModelCount += [math]::Max(0, (@(& ollama list 2>$null).Count - 1)) }
if ($LmsExe) { $ModelCount += @(& $LmsExe ls 2>$null | Where-Object { $_ -match '\d+(\.\d+)?\s*(GB|MB)' }).Count }

function Row($name, $found, $plan) { '{0,-22} {1,-30} {2}' -f $name, $found, $plan }
Say ''
Say (Row 'Part' 'Found' 'Plan')
Say (Row '----' '-----' '----')
Say (Row 'App installer (winget)' $(if ($HaveWinget) { 'yes' } else { 'missing' }) $(if ($HaveWinget) { 'use it' } else { 'set up if apps are needed' }))
Say (Row 'Node.js 18+' $(if ($NodeOk) { $NodeVer } else { 'missing' }) $(if ($NodeOk) { 'keep yours' } else { 'install (Windows will ask)' }))
Say (Row 'Git' $(if ($GitOk) { 'yes' } else { 'missing' }) $(if ($GitOk) { 'keep yours' } else { 'install (Windows will ask)' }))
Say (Row 'LM Studio' $(if ($LmStudioOk) { 'yes' } else { 'no' }) $(if ($LmStudioOk) { 'keep yours' } elseif (-not $OllamaOk) { 'install (recommended)' } else { '-' }))
Say (Row 'Ollama' $(if ($OllamaOk) { 'yes' } else { 'no' }) $(if ($OllamaOk) { 'keep yours' } else { 'optional' }))
if ($Others) { Say (Row 'Other engines' ($Others -join ', ') 'keep yours') }
Say (Row 'Pi agent' $(if ($PiOk) { 'yes' } else { 'no' }) $(if ($PiOk) { 'keep yours' } else { 'install (recommended)' }))
Say (Row 'The Holdout skills' $(if ($KeepPkgOk) { 'yes' } else { 'no' }) $(if ($KeepPkgOk) { 'update' } else { 'install' }))
Say (Row 'pi-client guardrails' $(if ($PiClientOk) { 'yes' } else { 'no' }) $(if ($PiClientOk) { 'keep yours' } else { 'install (recommended)' }))
if ($Agents) { Say (Row 'Other agents' ($Agents -join ', ') 'add the holdout skill') }
Say (Row 'Models already here' "$ModelCount" 'kept as they are')


# ---------------------------------------------------------------- 3. choices
Head 'Your choices'
$Plan = [ordered]@{}
if (-not $NodeOk) { if (Ask 'Install Node.js? Pi and The Holdout need it.') { $Plan.node = $true } else { Bad 'Without Node.js, Pi cannot run. The holdout skill will fall back to step-by-step instructions.' } }
if (-not $GitOk) { if (Ask 'Install Git? Pi uses it to install The Holdout.') { $Plan.git = $true } }

$Engine = $null
if ($LmStudioOk -and $OllamaOk) {
  $e = AskText 'You have LM Studio and Ollama. Which should run your models? (lmstudio, ollama, or none)' 'lmstudio'
  $Engine = if ($e -match 'oll') { 'ollama' } elseif ($e -match '^(none|no|n)$') { $null } else { 'lmstudio' }
} elseif ($LmStudioOk) {
  if (Ask 'Use your LM Studio to run models?') { $Engine = 'lmstudio' }
} elseif ($OllamaOk) {
  if (Ask 'Use your Ollama to run models?') { $Engine = 'ollama' }
}
if (-not $Engine) {
  if ($Others) { Say "  Your $($Others -join ', ') can run the models The Holdout downloads (GGUF files). Pi works best with LM Studio or Ollama, so the installer can add one alongside." }
  if (-not $LmStudioOk -and (Ask 'Install LM Studio? (recommended: an app with a window, and models are linked from your archive with no second copy)')) { $Plan.lmstudio = $true; $Engine = 'lmstudio' }
  elseif (-not $OllamaOk -and (Ask 'Install Ollama instead? (no app window; keeps its own copy of each model)' $false)) { $Plan.ollama = $true; $Engine = 'ollama' }
  else { Bad 'No engine: The Holdout can still archive models, but Pi will have no model to think with.' }
}

$WantPi = $PiOk
if (-not $PiOk) { $WantPi = Ask 'Install the Pi agent? (recommended: it runs The Holdout skills on your own model)' ; if ($WantPi) { $Plan.pi = $true } }
if ($WantPi -and -not $PiClientOk) { if (Ask 'Add pi-client guardrails? (recommended: they stop an agent from looping, faking results or breaking things)') { $Plan.piclient = $true } }
$Plan.keep = $WantPi
$AgentLinks = @()
foreach ($a in $Agents) { if (Ask "Also add the holdout skill to ${a}?") { $AgentLinks += $a } }

# Archive folders
$Best = $Drives | Where-Object { -not $_.DisplayRoot } | Select-Object -First 1
if (-not $Best) { $Best = $Drives | Select-Object -First 1 }
$DefArchive = "$($Best.Name):\AI-archive"; $DefSecond = 'none'
$Saved = $null
if ((Has 'node') -and (FindKeepJs)) { $sv = Keep @('settings'); if ($sv.ok) { $Saved = $sv.settings } }
if ($Saved) { $DefArchive = $Saved.archive -replace '/', '\'; if ($Saved.second_copy) { $DefSecond = $Saved.second_copy -replace '/', '\' } }
$Archive = AskText 'Where should your kept models live? (a drive with plenty of free space)' $DefArchive
$Second = AskText 'A second copy on another drive or a NAS, so it is a real backup? (a folder, or none)' $DefSecond

# Pi settings
$ConfigurePi = $false
if ($WantPi -and $Engine) { $ConfigurePi = Ask 'Point Pi at your local model? (your current Pi settings are backed up first)' }
$Shortcut = Ask 'Put a "Start my AI" shortcut on your desktop?'

# ---------------------------------------------------------------- 4. plan
Head 'The plan'
if ($Plan.node) { Info 'Install Node.js LTS (Windows asks for permission)' }
if ($Plan.git) { Info 'Install Git (Windows asks for permission)' }
if ($Plan.lmstudio) { Info 'Install LM Studio' }
if ($Plan.ollama) { Info 'Install Ollama' }
if ($Plan.pi) { Info 'Install the Pi agent (npm package @earendil-works/pi-coding-agent)' }
if ($Plan.keep) { Info "Install or update The Holdout skills ($Repo)" }
if ($Plan.piclient) { Info 'Install pi-client guardrails' }
foreach ($a in $AgentLinks) { Info "Add the holdout skill to $a" }
Info "Archive: $Archive   Second copy: $Second"
Info 'Choose and download a first model sized for this computer (you confirm the size first)'
if ($ConfigurePi) { Info 'Point Pi at that model (with a backup of your Pi settings)' }
if ($Shortcut) { Info 'Add a "Start my AI" shortcut to your desktop' }
Info 'Check that everything works, then open a short guide'
if (-not $HaveWinget -and ($Plan.node -or $Plan.git -or $Plan.lmstudio -or $Plan.ollama)) { Info 'Set up winget, Microsoft''s app installer, which the app installs need (you are asked first)' }
if (-not (Ask 'Go ahead?')) { exit 0 }

# Apps install through winget, Microsoft's app installer. If it is missing, set it up the way Microsoft documents:
# first switch on the copy Windows already has, then Microsoft's own repair tool, then the Microsoft Store.
if (-not $HaveWinget -and ($Plan.node -or $Plan.git -or $Plan.lmstudio -or $Plan.ollama)) {
  Head 'Setting up winget'
  Bad 'Installing apps needs winget, Microsoft''s app installer, and it is not set up on this PC yet.'
  if (Ask 'Set up winget now? (first by switching on the copy Windows already has; if that is not enough, with Microsoft''s own repair tool from the PowerShell Gallery)') {
    if ($DryRun) {
      Info '[dry run] would switch on winget (Microsoft App Installer)'
      Info '[dry run] if that is not enough, would install Microsoft''s repair tool (Microsoft.WinGet.Client) for your account and run it'
      Info '[dry run] if that fails too, would open App Installer in the Microsoft Store and stop'
      $HaveWinget = $true
    } else {
      try { Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe -ErrorAction Stop } catch { Info 'Switching on the built-in copy did not work; trying Microsoft''s repair tool next.' }
      for ($i = 0; $i -lt 5 -and -not $HaveWinget; $i++) { RefreshPath; $HaveWinget = Has 'winget'; if (-not $HaveWinget) { Start-Sleep -Seconds 2 } }
      if (-not $HaveWinget) {
        try {
          # Older Windows 10 builds do not use TLS 1.2 by default, which the PowerShell Gallery needs.
          [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
          if (-not (Get-PackageProvider -ListAvailable -Name NuGet -ErrorAction SilentlyContinue)) {
            Install-PackageProvider -Name NuGet -MinimumVersion 2.8.5.201 -Scope CurrentUser -Force -ErrorAction Stop | Out-Null
            Remember 'ps_modules' 'NuGet provider'; SaveRecord
          }
          Install-Module -Name Microsoft.WinGet.Client -Scope CurrentUser -Force -Repository PSGallery -ErrorAction Stop | Out-Null
          Remember 'ps_modules' 'Microsoft.WinGet.Client'; SaveRecord
          Import-Module Microsoft.WinGet.Client -ErrorAction Stop
          Repair-WinGetPackageManager -Force -Latest -ErrorAction Stop | Out-Null
        } catch { Info "Microsoft's repair tool could not finish (it said: $($_.Exception.Message.Split([Environment]::NewLine)[0].TrimEnd('.')))." }
        for ($i = 0; $i -lt 5 -and -not $HaveWinget; $i++) { RefreshPath; $HaveWinget = Has 'winget'; if (-not $HaveWinget) { Start-Sleep -Seconds 2 } }
      }
      if ($HaveWinget) { Good 'winget is ready' }
      else {
        Bad 'winget could not be set up here. Opening App Installer in the Microsoft Store: install or update it, then run this installer again.'
        Start-Process 'ms-windows-store://pdp/?ProductId=9NBLGGH4NNS1'; exit 1
      }
    }
  } else {
    foreach ($k in 'node', 'git', 'lmstudio', 'ollama') { $Plan.Remove($k) }
    if (-not $NodeOk) {
      # Pi, The Holdout skills and the model step all run on Node.js, so nothing useful is left to set up.
      Bad 'Without winget the installer cannot install Node.js 18 or newer, and Pi, The Holdout and the model download all need it.'
      Info 'Install Node.js LTS from https://nodejs.org (and Git from https://git-scm.com), then run this installer again.'
      exit 1
    }
    Bad 'Without winget the installer cannot install apps, so it skips those and sets up the rest.'
    if (-not (Has 'git') -and ($Plan.keep -or $Plan.piclient)) {
      $skipClient = $Plan.piclient
      foreach ($k in 'keep', 'piclient') { $Plan.Remove($k) }
      if ($KeepPkgOk) {
        Info 'Updating The Holdout skills needs Git, so the update is skipped. The version you have keeps working.'
        if ($skipClient) { Info 'pi-client guardrails also install through Git, so they are skipped too. Install Git from https://git-scm.com and run this installer again to add them.' }
      }
      else { Info 'The Holdout skills and pi-client install through Git, so they are skipped too. Install Git from https://git-scm.com and run this installer again to add them.' }
    }
    if (-not $LmStudioOk -and -not $OllamaOk) { $Engine = $null; $ConfigurePi = $false }
  }
}


# ---------------------------------------------------------------- 5. install
Head 'Installing'
if ($Plan.node) { InstallWithWinget 'OpenJS.NodeJS.LTS' 'Node.js' | Out-Null }
if ($Plan.git) { InstallWithWinget 'Git.Git' 'Git' | Out-Null }
if ($Plan.lmstudio) {
  if (InstallWithWinget 'ElementLabs.LMStudio' 'LM Studio') {
    Act 'open LM Studio once, so its command-line tool is set up' {
      $exe = "$env:LOCALAPPDATA\Programs\LM Studio\LM Studio.exe"
      if (Test-Path $exe) { Start-Process $exe }
      for ($i = 0; $i -lt 60 -and -not (LmsPath); $i++) { Start-Sleep -Seconds 2 }
      if (-not (LmsPath)) { throw 'LM Studio did not finish its first start. Open it once by hand, then run this installer again.' }
    } | Out-Null
  }
}
if ($Plan.ollama) { InstallWithWinget 'Ollama.Ollama' 'Ollama' | Out-Null }
RefreshPath
if ($Plan.pi) {
  if (Act 'install the Pi agent' { & npm install -g '@earendil-works/pi-coding-agent' | Out-Host; if ($LASTEXITCODE) { throw 'npm could not install Pi' } }) { Remember 'npm' '@earendil-works/pi-coding-agent' }
  RefreshPath
}
if ($Plan.keep) {
  if ($KeepPkgOk) { Act "update The Holdout skills ($KeepSource)" { & pi update $KeepSource | Out-Host; if ($LASTEXITCODE) { throw 'pi update failed' } } | Out-Null }
  elseif (Act 'install The Holdout skills' { & pi install 'git:github.com/Daeliel/holdout' | Out-Host; if ($LASTEXITCODE) { throw 'pi install failed' } }) { Remember 'pi_packages' 'git:github.com/Daeliel/holdout' }
}
if ($Plan.piclient) {
  if (Act 'install pi-client guardrails' { & pi install 'git:github.com/Daeliel/pi-client' | Out-Host; if ($LASTEXITCODE) { throw 'pi install failed' } }) { Remember 'pi_packages' 'git:github.com/Daeliel/pi-client' }
}
foreach ($a in $AgentLinks) {
  $target = if ($a -eq 'Claude Code') { Join-Path $HOME '.claude\skills\holdout' } else { Join-Path $HOME '.agents\skills\holdout' }
  $source = Join-Path $PiDir 'git\github.com\Daeliel\holdout\skills\models\holdout'
  if (-not (Test-Path $source)) { $source = Join-Path $RepoRoot 'skills\models\holdout' }
  if (Test-Path $target) { Good "$a already has the holdout skill"; continue }
  if (Act "add the holdout skill to $a" { New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null; cmd /c mklink /J "$target" "$source" | Out-Null; if (-not (Test-Path $target)) { throw 'could not create the link' } }) { Remember 'links' $target }
}
SaveRecord

# ---------------------------------------------------------------- 6. first model
Head 'Your first model'
$Model = $null
if (-not (Has 'node')) { Bad 'Node.js is not available, so the first model has to wait. Install Node.js and run this installer again.' }
elseif ($DryRun -and -not (FindKeepJs)) { Info '[dry run] would choose and download the first model with the holdout skill' }
else {
  $script:KeepJs = FindKeepJs
  $set = Keep @('settings')
  if (-not $set.ok -or $set.need -eq 'setup') {
    if ($DryRun) { Info "[dry run] would save holdout settings: archive $Archive, second copy $Second, engine $Engine" }
    else { $r = Keep @('setup', '--archive', $Archive, '--second', $Second, '--engine', $(if ($Engine) { $Engine } else { 'none' })); Info $r.say }
  } else {
    $savedSecond = if ($set.settings.second_copy) { $set.settings.second_copy } else { 'none' }
    if (-not (SamePath $set.settings.archive $Archive) -or -not (SamePath $savedSecond $Second) -or ($Engine -and $set.settings.engine -ne $Engine)) {
      $sets = @('settings', '--set', "archive=$Archive", '--set', "second_copy=$Second"); if ($Engine) { $sets += @('--set', "engine=$Engine") }
      if ($DryRun) { Info "[dry run] would update holdout settings: archive $Archive, second copy $Second, engine $Engine" }
      else { $r = Keep $sets; Info $r.say }
    }
  }
  $st = Keep @('starter')
  if ($st.ok) { Info $st.say } else { Bad $st.say }
  if ($st.ok) {
    Say ''
    Say '  Speeds are estimates. A token is about three quarters of a word; people read about 5 to 8 tokens a second.'
    Say '  All sizes, if you prefer another:'
    foreach ($t in $st.tiers) { Info ("  {0,-6} {1,-58} {2,6} GB  {3}" -f $t.tier, $t.repo, (Num $t.size_gb), $t.speed) }
    $defTier = $st.tier
    if ($st.faster) {
      Say ''
      Say '  This PC can run two good choices:'
      Info "  smarter: $($st.repo), $(Num $st.size_gb) GB, $($st.speed). Bigger and stronger, but part of it runs from system memory."
      Info "  faster:  $($st.faster.repo), $(Num $st.faster.size_gb) GB, $($st.faster.speed). Runs fully on your graphics card."
      Say '  For an agent like Pi, speed matters: every step waits for the model, so faster is the default.'
      Say "  You can add the other one later: in Pi, say get $(($st.repo -split '/')[-1])"
      while ($true) {
        $pickSF = (AskText 'Which do you want? (faster or smarter)' 'faster').ToLower()
        # Tier names first: 'small' must not be read as 'smarter', nor 'floor' as 'faster'.
        if ($pickSF -in @('large', 'mid', 'small', 'floor')) { $defTier = $pickSF; break }
        if ($pickSF -match '^f') { $defTier = $st.faster.tier; break }
        if ($pickSF -match '^s') { $defTier = $st.tier; break }
        Say '  Please type faster or smarter (or a tier name: large, mid, small, floor).'
      }
    }
    $validTiers = @($st.tiers | Where-Object { $_.fit -ne 'too big' } | ForEach-Object { $_.tier })
    while ($true) {
      $tier = (AskText "Press Enter to download it, or type another tier ($($validTiers -join ', ')), or none" $defTier).ToLower()
      if ($tier -eq 'none' -or $validTiers -contains $tier) { break }
      Say "  Please type one of: $($validTiers -join ', '), or none."
    }
    if ($tier -ne 'none') {
      if ($tier -ne $st.tier) { $st = Keep @('starter', '--tier', $tier); Info $st.say }
      $Model = if ($st.ok) { $st } else { $null }
      if (-not $Model) { }
      elseif ($DryRun) { Info "[dry run] would download $($st.repo) ($(Num $st.size_gb) GB), check it and record it$(if ($Engine) { ", then add it to $(EngineName $Engine)" })" }
      else {
        $ch = Keep @('choose', $st.repo); Info $ch.say
        if ($ch.ok -and $ch.enough_space -and -not $ch.gated) {
          $dlArgs = @('download', $st.repo, '--file', $ch.choice.file, '--revision', $ch.revision)
          if ($ch.choice.sha256_from_log) { $dlArgs += @('--sha256', $ch.choice.sha256_from_log) }
          $dl = Keep $dlArgs; Info $dl.say
          $res = FollowJob 'download'
          if ($res.state -eq 'done') {
            if ($Second -ne 'none') { $cp = Keep @('copy', $st.repo); Info $cp.say; if ($cp.ok) { FollowJob 'copy' | Out-Null } }
            $rec = Keep @('record', $st.repo); Info $rec.say
            if ($Engine) {
              $reg = Keep @('register', $st.repo, '--engine', $Engine); Info $reg.say
              $regName = $reg.name
              if ($reg.background) { $reg = FollowJob 'register' }
              $Model | Add-Member -NotePropertyName ollama_name -NotePropertyValue $regName -Force
            }
          } else { Bad 'The model did not finish. Run this installer again to resume, or ask Pi to "get the latest picks" later.'; $Model = $null }
        } else { $Model = $null }
      }
    }
  }
}

# ---------------------------------------------------------------- 7. connect Pi
$ModelId = $null; $ProviderName = $null; $BaseUrl = $null; $LmsKey = $null
if ($Model -and $Engine -eq 'lmstudio') {
  $ProviderName = 'holdout-lmstudio'; $BaseUrl = 'http://localhost:1234/v1'; $ModelId = 'holdout-starter'
  $LmsKey = "$($Model.repo)/$($Model.file)"
}
if ($Model -and $Engine -eq 'ollama') {
  $ProviderName = 'holdout-ollama'; $BaseUrl = 'http://localhost:11434/v1'
  $ModelId = if ($Model.ollama_name) { $Model.ollama_name } else { 'holdout/starter' }
}
if ($ConfigurePi -and $ModelId) {
  Head 'Connecting Pi to your model'
  Act 'back up and update Pi settings' {
    New-Item -ItemType Directory -Force -Path $PiDir | Out-Null
    foreach ($f in 'models.json', 'settings.json') {
      $p = Join-Path $PiDir $f
      if (Test-Path $p) { $b = "$p.keep-backup-$Stamp"; Copy-Item $p $b; Remember 'backups' $b }
    }
    $mp = Join-Path $PiDir 'models.json'
    $models = [pscustomobject]@{}
    if (Test-Path $mp) {
      try { $models = Get-Content $mp -Raw -Encoding UTF8 | ConvertFrom-Json }
      catch {
        Bad "Your Pi models.json has comments or other things this installer cannot read safely, so it was left unchanged."
        Info "To use your new model in Pi, add this provider to it by hand: name $ProviderName, baseUrl $BaseUrl, api openai-completions, model id $ModelId."
        return
      }
    }
    if (-not $models.providers) { $models | Add-Member -NotePropertyName providers -NotePropertyValue ([pscustomobject]@{}) -Force }
    $provider = [pscustomobject]@{
      name = 'The Holdout (local)'; baseUrl = $BaseUrl; api = 'openai-completions'; apiKey = $(if ($Engine -eq 'ollama') { 'ollama' } else { 'lm-studio' })
      models = @([pscustomobject]@{ id = $ModelId; name = "$($Model.repo) (The Holdout starter)"; contextWindow = 32768; maxTokens = 8192; reasoning = $true })
    }
    $models.providers | Add-Member -NotePropertyName $ProviderName -NotePropertyValue $provider -Force
    $models | ConvertTo-Json -Depth 10 | Set-Content -Path $mp -Encoding UTF8
    $sp = Join-Path $PiDir 'settings.json'
    $settings = [pscustomobject]@{}
    if (Test-Path $sp) { try { $settings = Get-Content $sp -Raw -Encoding UTF8 | ConvertFrom-Json } catch { Bad "Your Pi settings.json could not be read, so it was left unchanged. In Pi, type /model and choose $ModelId."; return } }
    $settings | Add-Member -NotePropertyName defaultProvider -NotePropertyValue $ProviderName -Force
    $settings | Add-Member -NotePropertyName defaultModel -NotePropertyValue $ModelId -Force
    $settings | ConvertTo-Json -Depth 10 | Set-Content -Path $sp -Encoding UTF8
  } | Out-Null
  SaveRecord
}

# ---------------------------------------------------------------- 8. start script and shortcut
$StartBat = Join-Path $Archive 'Start my AI.bat'
$lines = @('@echo off', 'rem Starts your local AI and opens Pi. Made by The Holdout installer.')
if ($Engine -eq 'lmstudio') {
  # %USERPROFILE% instead of the literal path: the .bat is ASCII and user names can have other letters.
  $lmsBat = LmsPath; if (-not $lmsBat) { $lmsBat = Join-Path $HOME '.lmstudio\bin\lms.exe' }
  $lmsBat = $lmsBat -replace ('^' + [regex]::Escape($HOME)), '%USERPROFILE%'
  $lines += "`"$lmsBat`" server start"
  if ($LmsKey) { $lines += "`"$lmsBat`" load `"$LmsKey`" --identifier holdout-starter --context-length 32768" }
}
if ($Engine -eq 'ollama') { $lines += 'start "" /min ollama serve' }
$lines += 'cd /d "%USERPROFILE%"'
$lines += 'pi'
if ($WantPi -or $Engine) {
  Act "write $StartBat" { New-Item -ItemType Directory -Force -Path $Archive | Out-Null; Set-Content -Path $StartBat -Value $lines -Encoding ASCII } | Out-Null
  Remember 'files' $StartBat
  if ($Shortcut) {
    $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Start my AI.lnk'
    Act 'add the desktop shortcut' {
      $sh = New-Object -ComObject WScript.Shell; $s = $sh.CreateShortcut($lnk)
      $s.TargetPath = $StartBat; $s.WorkingDirectory = $Archive; $s.Save()
    } | Out-Null
    Remember 'files' $lnk
  }
}
SaveRecord

# ---------------------------------------------------------------- 9. checks
Head 'Checking everything'
$fails = 0
function Check([string]$name, [bool]$ok, [string]$why) { if ($ok) { Good $name } else { Bad "${name}: $why"; $script:fails++ } }
if ($DryRun) { Info '[dry run] would check each part and send the model a one-line test message' }
else {
  RefreshPath
  Check 'Node.js' ((FirstLine (& node --version 2>$null)) -match '^v') 'node does not answer'
  Check 'Git' (Has 'git') 'git is not on the PATH'
  if ($WantPi) {
    Check 'Pi agent' (Has 'pi') 'pi is not on the PATH; open a new window and try "pi"'
    Check 'The Holdout skills in Pi' ((& pi list 2>$null | Out-String) -match 'Daeliel/(holdout|the-keep)') 'run: pi install git:github.com/Daeliel/holdout'
  }
  $v = Keep @('version'); Check "keep script $($v.installed)" ([bool]$v.ok) 'the keep script did not answer'
  if ($ModelId) {
    if ($Engine -eq 'lmstudio') {
      $lms = LmsPath
      & $lms server start 2>$null | Out-Null
      & $lms load $LmsKey --identifier holdout-starter --context-length 32768 2>$null | Out-Host
    }
    $alive = $false
    for ($i = 0; $i -lt 15 -and -not $alive; $i++) { try { Invoke-RestMethod "$BaseUrl/models" -TimeoutSec 5 | Out-Null; $alive = $true } catch { Start-Sleep -Seconds 2 } }
    Check "$(EngineName $Engine) is running" $alive "nothing answers at $BaseUrl"
    if ($alive) {
      $reply = ''
      try {
        $body = @{ model = $ModelId; max_tokens = 400; messages = @(@{ role = 'user'; content = 'Reply with the single word OK.' }) } | ConvertTo-Json -Depth 5
        $resp = Invoke-RestMethod "$BaseUrl/chat/completions" -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 300
        $reply = "$($resp.choices[0].message.content) $($resp.choices[0].message.reasoning_content)".Trim()
      } catch { $reply = '' }
      Check 'The model answers' ($reply.Length -gt 0) 'the model did not reply to a test message'
    }
  }
}

# ---------------------------------------------------------------- 10. guide
$Guide = Join-Path $Archive 'Start here.md'
$guideText = @"
# Your own AI: start here

Set up by The Holdout installer $InstallerVersion on $(Get-Date -Format 'yyyy-MM-dd').

## Start it
Double-click **Start my AI**$(if ($Shortcut) { ' on your desktop, or' } else { ' in' }) ``$StartBat``. It $(if ($Engine) { 'starts ' + (EngineName $Engine) + ' and ' } else { '' })opens Pi.
Your first model: $(if ($Model) { "$($Model.repo), $(Num $Model.size_gb) GB" } else { 'none yet. Start Pi and say: get the latest picks' }).

## Things to try in Pi
- ``get the latest picks``: add the newsletter's newest recommended models to your holdout
- ``get qwen3 4b``: get any model by name, or say ``add qwen3 4b to my holdout``
- ``add my qwen3 4b to Ollama``: make a kept model show up in another engine

## Where things are
- Your models: $Archive (list: MANIFEST.md)
- Second copy: $Second
- Installer log: $LogFile

## Keep it up to date
- The Holdout skills: ``pi update git:github.com/Daeliel/holdout``
- New model picks need no update: Pi reads them fresh every time.

## Remove it
Run ``install-windows.bat -Uninstall`` from the folder you installed from. It removes only what the installer added, never your models.

## Something went wrong?
Tell me: $Issues
Attach the installer log and say which model you used.

Everything here is provided as is. What you download and run is your responsibility. Licenses of the models are yours to respect.
"@
Act "write the guide to $Guide" { Set-Content -Path $Guide -Value $guideText -Encoding UTF8 } | Out-Null
Remember 'files' $Guide
SaveRecord

Head 'Finished'
if ($fails -gt 0) { Bad "$fails check(s) did not pass. The guide and the log say what to do. Report it here if it stays stuck: $Issues" }
elseif (-not $Model) { Bad 'Set up, but no model yet. Run the installer again, or start Pi and say: get the latest picks.' }
elseif (-not $Engine) { Bad 'Your model is kept, but no engine runs it yet. Install LM Studio or Ollama and run this installer again.' }
else { Good 'Everything is in place.' }
if ($Engine) { if ($Shortcut) { Say 'Start it any time: double-click Start my AI on your desktop.' } else { Say "Start it any time: double-click Start my AI in $Archive." } }
Say "Guide: $Guide"
Say "Problems or ideas: $Issues"
if (-not $DryRun -and (Test-Path $Guide)) { Start-Process notepad.exe $Guide }
try { Stop-Transcript | Out-Null } catch { }
