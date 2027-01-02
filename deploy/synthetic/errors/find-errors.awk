# Reads the log of one container (docker logs --timestamps) and prints one line for each failure:
#   time <tab> service <tab> version <tab> type <tab> place
# Only names out of the program leave this file: the class of the error, the class, method, file and line where it happened, a fixed code, a page
# address without its record numbers. The MESSAGE of an error is never printed, because it can hold a name, a number or a value of a patient.
# Everything printed is built from patterns that allow those names only; what does not fit is replaced by a fixed word.
# Variables: svc (compose service), ver (commit). Works with gawk, mawk and busybox awk: no {n} in a pattern.
function last_part(s, p, n) { n = split(s, p, /[.\/]/); return p[n] }
function is_class(s) { return s ~ /^[A-Za-z_$][A-Za-z0-9_$.]*$/ && length(s) <= 160 && (s ~ /(Exception|Error|Throwable)$/ || s ~ /^[a-z][a-z0-9_]*\.[A-Za-z0-9_.]*[A-Z][A-Za-z0-9_$]*$/) }
function code(s) { return (s ~ /^[A-Za-z][A-Za-z_.-]*$/ && length(s) <= 60) ? s : "" }
function json(s, k, r) { r = "\"" k "\":\""; k = index(s, r); if (!k) return ""; s = substr(s, k + length(r)); k = index(s, "\""); return k ? substr(s, 1, k - 1) : "" }
function put(t, ty, pl) { print t "\t" svc "\t" ver "\t" ty "\t" (pl == "" ? "-" : pl) }
function done_() {
  if (type != "") put(at, (root != "" && root != type) ? type " < " root : type, place != "" ? place : lg)
  type = root = place = lg = ""; own = frames = 0
}
# The place in one line of a stack trace, or nothing.
function frame(s, f, a, n, p) {
  sub(/^[ \t]*at +/, "", s)
  if (match(s, /\([A-Za-z0-9_]+\.java:[0-9]+\)/)) {
    f = substr(s, RSTART, RLENGTH); a = substr(s, 1, RSTART - 1); sub(/^.*\//, "", a)
    if (a !~ /^[A-Za-z0-9_.$<>]+$/) return ""
    n = split(a, p, /\./); return (n > 1 ? p[n - 1] "." : "") p[n] f
  }
  if (match(s, /[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(mjs|cjs|js|tsx|ts):[0-9]+/)) return substr(s, RSTART, RLENGTH)
  return ""
}
BEGIN { OFS = "\t"; if (svc !~ /^[a-z0-9-]+$/) svc = "unknown"; if (ver !~ /^[A-Za-z0-9._-]+$/) ver = "unknown"; ver = substr(ver, 1, 12); lg = "" }
{
  sub(/\r$/, ""); gsub(/\033\[[0-9;]*m/, "")
  t = $1; if (t !~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]/) next
  line = substr($0, length(t) + 2); t = substr(t, 1, 19) "Z"
}
svc ~ /^(postgres|pg-a|pg-b)$/ {
  # A refused row is daily work of a database and no fault. These are.
  if (line ~ /PANIC: /) put(t, "database_panic", ""); else if (line ~ /No space left on device/) put(t, "disk_full", ""); else if (line ~ /(ERROR|FATAL): +out of memory/) put(t, "out_of_memory", "")
  next
}
svc == "web" {
  # The web server writes its own line (apps/web/lib/error-report.mjs). What Next.js prints for the same failure is passed over, or it would count twice.
  if (line ~ /^medicuria\.error \{/) {
    ty = json(line, "type"); pl = json(line, "route"); f = json(line, "at")
    if (ty !~ /^[A-Za-z][A-Za-z0-9_]*$/ || length(ty) > 60) ty = "Error"
    if (pl !~ /^\/[a-zA-Z0-9_:\/().\[\]-]*$/ || pl ~ /[0-9][0-9][0-9][0-9]/ || length(pl) > 160) pl = ""
    if (f !~ /^[A-Za-z0-9_.~-]+:[0-9]+(:[0-9]+)?$/ || length(f) > 100) f = ""
    put(t, (line ~ /"where":"browser"/ ? "browser " : "") ty, pl (pl != "" && f != "" ? " " : "") f)
  } else if (line ~ /^medicuria\.speed_alarm \{/) {
    pl = json(line, "slowest"); sub(/ p95 .*/, "", pl); if (pl !~ /^[A-Z]+ \/[a-zA-Z0-9_:\/-]*$/ || pl ~ /[0-9][0-9][0-9][0-9]/) pl = ""
    put(t, "slow_answers", pl)
  } else if (line ~ /(unhandledRejection|uncaughtException)/) put(t, "unhandled_failure", "")
  next
}
line ~ /^\{/ {
  done_(); quiet = 0
  if (line ~ /"level":"(ERROR|FATAL)"/) { c = code(json(line, "code")); e = code(json(line, "event")); put(t, c != "" ? c : "logged_error", e) }
  next
}
line ~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9][T ][0-9:.,]+(Z|[+-][0-9:]+)? +(ERROR|FATAL|WARN|INFO|DEBUG|TRACE) / {
  done_(); split(line, w, / +/); quiet = !(w[2] == "ERROR" || w[2] == "FATAL"); if (quiet) next
  at = t; type = "logged_error"; rest = ""
  if (match(line, /\] +[A-Za-z0-9_.$\/\[\]-]+ +: /)) {
    lg = substr(line, RSTART + 1, RLENGTH - 1); rest = substr(line, RSTART + RLENGTH); gsub(/[^A-Za-z.$_]/, "", lg); lg = last_part(lg)
  }
  split(rest, w, / +/)
  if (w[1] == "database_failure" && is_class(w[2])) type = last_part(w[2]) ((w[3] == "SQLSTATE" && w[4] ~ /^[0-9A-Z][0-9A-Z][0-9A-Z][0-9A-Z][0-9A-Z]$/) ? " SQLSTATE " w[4] : "")
  next
}
line ~ /OutOfMemoryError/ && line !~ /^[ \t]*at / { done_(); put(t, "OutOfMemoryError", ""); quiet = 1; next }
quiet { next }
line ~ /^[ \t]+at / {
  if (type == "" || own) next
  frames++; f = frame(line)
  if (line ~ /[ \/]org\.medicuria\./ && f != "") { place = f; own = 1 } else if (place == "") place = f
  next
}
line ~ /^Caused by: / { c = line; sub(/^Caused by: /, "", c); sub(/[: ].*$/, "", c); if (type != "" && is_class(c)) root = last_part(c); next }
{
  c = line; sub(/^Exception in thread "[^"]*" /, "", c); sub(/^Uncaught /, "", c); sub(/[: ].*$/, "", c)
  if (!is_class(c) || line ~ /^[ \t]/) next
  if (type != "" && type != "logged_error") { if (!frames) next; done_() }
  at = t; type = last_part(c)
}
END { done_() }
