#!/bin/sh
# Prints one progress line for a download into a folder.
# Usage: sh progress.sh <folder> <expected_bytes> <file_name>
# Run it at every check. It remembers the last check in the temp folder
# to work out speed and time left, so the agent never does the math.
dir="$1"; total="$2"; label="$3"
key=$(printf '%s' "$dir" | cksum | cut -d' ' -f1)
state="${TMPDIR:-/tmp}/keep-progress-$key"
now=$(date +%s)
kb=$(du -sk "$dir" 2>/dev/null | cut -f1)
size=$(( ${kb:-0} * 1024 ))
ps=0; pt=0
[ -f "$state" ] && read ps pt < "$state"
echo "$size $now" > "$state"
awk -v s="$size" -v t="$total" -v ps="$ps" -v pt="$pt" -v n="$now" -v l="$label" '
function fmt(x) {
  if (x < 90) return "about " int(x + 0.5) " s"
  if (x < 5400) return "about " int(x / 60 + 0.5) " min"
  return sprintf("about %.1f h", x / 3600)
}
BEGIN {
  pct = (t > 0) ? int(s * 100 / t) : 0
  line = sprintf("Downloading %s: %.1f of %.1f GB (%d%%)", l, s / 1e9, t / 1e9, pct)
  if (pt > 0 && n > pt) {
    r = (s - ps) / (n - pt)
    if (r > 0) line = line sprintf(", %.0f MB/s, %s left", r / 1e6, fmt((t - s) / r))
    else line = line ", no progress since last check"
  }
  print line
}'
