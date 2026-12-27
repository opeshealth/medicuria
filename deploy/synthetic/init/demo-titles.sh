#!/bin/sh
# Applies init/demo-titles.catalog to generated secrets: demo-titles.sh <secrets root> <catalog>. DEMO ONLY, safe to run again.
# Each title is a person of their own (own subject, kept on later runs) with an exact copy of the rights of one existing account: issuer entitlements,
# clinical roster grant and operations grant. Run it after job-accounts.sh. Restart oidc-issuer and clinical-core afterwards.
# Without MEDICURIA_SYNTHETIC_DEMO_TITLES=1, or where the job buttons are off, it changes nothing. Live always runs it without (compose.live.yaml).
set -eu
OUT=$1; CAT=$2
[ "${MEDICURIA_SYNTHETIC_DEMO_TITLES:-0}" = 1 ] || { echo "demo titles: switched off on this installation"; exit 0; }
[ "$(cat "$OUT/issuer/demo_personas" 2>/dev/null || true)" != 0 ] || { echo "demo titles: the job buttons are off here, nothing to do"; exit 0; }
ROSTER="$OUT/clinical-core/roster.txt"; PERSONAS="$OUT/issuer/personas.txt"; OPS="$OUT/seed/ops_grants.txt"
# New people first: a fresh id for each title; one that has an account already keeps its own (its line in the personas file is read after this one).
IDS="$PERSONAS.titles.ids"
{ tr -d '\r' < "$CAT" | awk -F'|' '!/^#/&&NF{print $1}'; echo =; od -An -v -N 8192 -tx1 /dev/urandom; } | awk '
 $0=="="{ hex=1; next } !hex{ key[++n]=$1; next } { gsub(/[^0-9a-f]/,""); h=h $0 }
 END{ if(length(h)<32*n)exit 1
   for(i=1;i<=n;i++){ x=substr(h,32*i-31,32); print key[i] "|" substr(x,1,8) "-" substr(x,9,4) "-4" substr(x,14,3) "-8" substr(x,18,3) "-" substr(x,21,12) } }' > "$IDS"
# The three files are worked out whole and only then written, so an unknown account changes nothing. One grant is one account; the clinical service
# refuses a longer list when it starts (the same limit as in job-accounts.sh).
CLINICAL_GRANTS_MAX=400
if ! tr -d '\r' < "$CAT" | awk -F'|' -v max="$CLINICAL_GRANTS_MAX" -v np="$PERSONAS.titles" -v nr="$ROSTER.titles" -v no="$OPS.titles" '
 function stop(m){ print "demo titles: " m > "/dev/stderr"; bad=1; exit 1 }
 FILENAME==ARGV[1]{ id[$1]=$2; next }
 FILENAME==ARGV[2]{ pl[++p]=$0; pk[p]=$1; if($0!~/^#/){ line[$1]=$0; id[$1]=$3; ent[$1]=$7; scope[$1]=$4 "|" $5 "|" $6 } next }
 FILENAME==ARGV[3]{ rl[++r]=$0; i=index($0,"="); if(substr($0,1,6)=="grant."&&i){ split(substr($0,1,i-1),k,"."); v=substr($0,i+1); g[k[2],k[3]]=v; if(k[3]=="actor"){ num[v]=k[2]; grants++ } if(k[2]+0>top)top=k[2]+0 } next }
 FILENAME==ARGV[4]{ ol[++o]=$0; ok[o]=$1; next }
 /^#/||!NF{ next }
 { if($1!~/^title[a-z]+$/)stop("the key " $1 " must start with title")
   if(!($3 in line))stop($1 " names an unknown account " $3)
   t[++n]=$1; label[$1]=$2; from[$1]=$3; mine[id[$1]]=1 }
 END{ if(bad)exit 1
   for(i=1;i<=n;i++){ s=num[id[from[t[i]]]]; d=num[id[t[i]]]; if(s!=""&&d==""){ d=++top; grants++; fresh[d]=s; order[++f]=d; owner[d]=id[t[i]] } else if(d!="")copy[d]=s==""?"none":s }
   if(grants>max)stop("the clinical roster holds more than " max " grants")
   printf "" > np; printf "" > nr; printf "" > no
   for(i=1;i<=p;i++)if(!(pk[i] in from))print pl[i] > np
   for(i=1;i<=n;i++)print t[i] "|" label[t[i]] "|" id[t[i]] "|" scope[from[t[i]]] "|" ent[from[t[i]]] > np
   for(i=1;i<=r;i++){ split(substr(rl[i],1,index(rl[i],"=")-1),k,"."); s=copy[k[2]]
     # A title whose account has no clinical grant any more keeps its line, withdrawn.
     if(k[1]=="grant"&&s!=""&&(k[3]=="capabilities"||k[3]=="patients"||k[3]=="revoked"))print "grant." k[2] "." k[3] "=" (s=="none"?(k[3]=="revoked"?"true":""):g[s,k[3]]) > nr
     else print rl[i] > nr }
   m=split("tenant facility capabilities patients facilityActive shiftActive revoked",w," ")
   for(i=1;i<=f;i++){ d=order[i]; print "grant." d ".actor=" owner[d] > nr; for(j=1;j<=m;j++)print "grant." d "." w[j] "=" g[fresh[d],w[j]] > nr }
   for(i=1;i<=o;i++)if(!(ok[i] in mine))print ol[i] > no
   for(i=1;i<=n;i++){ c=split(ent[from[t[i]]],e,";"); for(j=1;j<=c;j++)if(index(e[j],"medicuria-synthetic-operations=")==1&&length(e[j])>31)print id[t[i]] "|" substr(e[j],32) > no }
   print "demo titles applied: " n }
' "$IDS" "$PERSONAS" "$ROSTER" "$OPS" -; then rm -f "$IDS" "$PERSONAS.titles" "$ROSTER.titles" "$OPS.titles"; exit 1; fi
# cat keeps the owner and mode of the files the services read.
for f in "$PERSONAS" "$ROSTER" "$OPS"; do cat "$f.titles" > "$f"; rm -f "$f.titles"; done
rm -f "$IDS"
