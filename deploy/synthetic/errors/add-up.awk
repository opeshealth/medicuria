# Adds new failures (5 columns, find-errors.awk) to the list kept so far (8 columns) and drops what is older than "oldest" (yyyy-mm-ddThh).
# List: hour, service, version, type, place, count, first, last. One line for each hour and kind of failure, at most "most" lines; what is over
# goes together in one line of its hour, so that the counts stay true.
BEGIN { FS = OFS = "\t"; if (!most) most = 500 }
NF == 8 { h = $1; k = $1 FS $2 FS $3 FS $4 FS $5; c = $6 + 0; a = $7; b = $8 }
NF == 5 { h = substr($1, 1, 13); k = h FS $2 FS $3 FS $4 FS $5; c = 1; a = b = $1 }
NF != 8 && NF != 5 { next }
h < oldest || c < 1 { next }
{
  if (!(k in n) && ++lines > most) k = h FS "several" FS "-" FS "other_failures" FS "-"
  n[k] += c; if (!(k in first) || a < first[k]) first[k] = a; if (b > last[k]) last[k] = b
}
END { for (k in n) print k, n[k], first[k], last[k] }
