# Prints one progress line for a download into a folder.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File progress.ps1 <folder> <expected_bytes> <file_name>
# Run it at every check. It remembers the last check in the temp folder
# to work out speed and time left, so the agent never does the math.
param([string]$Dir, [double]$Total, [string]$Label)
$inv = [Globalization.CultureInfo]::InvariantCulture
$sha = [Security.Cryptography.SHA1]::Create()
$key = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Dir)))).Replace('-', '').Substring(0, 12)
$state = Join-Path $env:TEMP "keep-progress-$key.txt"
$now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$size = (Get-ChildItem -LiteralPath $Dir -Recurse -Force -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
if (-not $size) { $size = 0 }
$pct = if ($Total -gt 0) { [math]::Floor($size * 100 / $Total) } else { 0 }
$line = [string]::Format($inv, "Downloading {0}: {1:0.0} of {2:0.0} GB ({3}%)", $Label, ($size / 1e9), ($Total / 1e9), $pct)
if (Test-Path -LiteralPath $state) {
  $p = (Get-Content -LiteralPath $state) -split ' '
  $ps = [double]::Parse($p[0], $inv); $pt = [double]::Parse($p[1], $inv)
  if ($now -gt $pt) {
    $r = ($size - $ps) / ($now - $pt)
    if ($r -gt 0) {
      $left = ($Total - $size) / $r
      if ($left -lt 90) { $l = [string]::Format($inv, "about {0:0} s", $left) }
      elseif ($left -lt 5400) { $l = [string]::Format($inv, "about {0:0} min", $left / 60) }
      else { $l = [string]::Format($inv, "about {0:0.0} h", $left / 3600) }
      $line += [string]::Format($inv, ", {0:0} MB/s, {1} left", ($r / 1e6), $l)
    } else { $line += ", no progress since last check" }
  }
}
Set-Content -LiteralPath $state -Value ([string]::Format($inv, "{0} {1}", $size, $now))
$line
