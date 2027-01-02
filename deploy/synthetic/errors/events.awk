# Makes one Sentry envelope for each kind of failure of this look, for a receiver that speaks the Sentry protocol (GlitchTip).
# In: the 5 columns of find-errors.awk. Out: one line for each event, with \n written where the envelope has a line break.
# Variables: run (hexadecimal, 24 characters, new at every look), most (events in one look).
function esc(s) { gsub(/[\\"]/, "", s); gsub(/[^ -~]/, "", s); return s }
BEGIN { FS = "\t" }
NF == 5 { k = $2 FS $3 FS $4 FS $5; if (!(k in n)) order[++m] = k; n[k]++; if ($1 > last[k]) last[k] = $1 }
END {
  for (i = 1; i <= m && i <= most; i++) {
    split(order[i], p, FS); id = run sprintf("%08x", i)
    printf "{\"event_id\":\"%s\"}\\n{\"type\":\"event\",\"content_type\":\"application/json\"}\\n", id
    printf "{\"event_id\":\"%s\",\"timestamp\":\"%s\",\"platform\":\"other\",\"level\":\"error\",\"logger\":\"%s\",\"release\":\"%s\",\"transaction\":\"%s\",", id, last[order[i]], esc(p[1]), esc(p[2]), esc(p[4])
    printf "\"tags\":{\"service\":\"%s\"},\"extra\":{\"times_in_this_look\":%d},\"fingerprint\":[\"%s\",\"%s\",\"%s\"],", esc(p[1]), n[order[i]], esc(p[1]), esc(p[3]), esc(p[4])
    printf "\"exception\":{\"values\":[{\"type\":\"%s\",\"value\":\"%s, %s\"}]}}\\n\n", esc(p[3]), esc(p[1]), esc(p[4])
  }
}
