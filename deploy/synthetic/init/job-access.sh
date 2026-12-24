#!/bin/sh
# Prints the SQL that installs the jobs of init/job-access.catalog in the identity database: job-access.sh <secrets root> <catalog>.
# Run by init/identity-init.sh, as medicuria_identity_owner. Each job copies the rights of its job account: the issuer entitlements per service and
# the clinical roster grant. The department-head rows hold what the <key>2 account has more, only where it is a department head (not a colleague).
# A person ticked as head of department also reads the activity log of that department, whatever the job: the rights of the departmenthead persona,
# unless the job already reads the log. That persona also signs in to other services (own pages, phone): only its log service counts here. Installing again changes nothing unless a right changed. No person is created and nobody is given anything.
# At the end: the names of the confidential rights no job holds, so an administrator can give them to a job (job_roles_reserved_rights_v1.sql).
set -eu
S=$1; CAT=$2
PERSONAS="$S/issuer/personas.txt"; ROSTER="$S/clinical-core/roster.txt"
first=$(grep -v '^#' "$PERSONAS" | head -1)
TENANT=$(printf '%s' "$first" | cut -d'|' -f4); FACILITY=$(printf '%s' "$first" | cut -d'|' -f5); CELL=$(printf '%s' "$first" | cut -d'|' -f6)
for id in "$TENANT" "$FACILITY" "$CELL"; do
  printf '%s' "$id" | grep -Eq '^[0-9a-f-]+$' || { echo "job access: no usable tenant, facility or cell in the personas file" >&2; exit 1; }
done
echo "SELECT set_config('medicuria.cell','$CELL',false),set_config('medicuria.facility','$FACILITY',false);"
printf 'SELECT medicuria_identity.install_job_access($a$%s$a$,$a$%s$a$,$a$%s$a$,$jobs$[\n' "$CELL" "$FACILITY" "$TENANT"
# File order: the roster (what each subject may do in clinical-core), the personas, then the catalog.
awk '
 FILENAME==ARGV[1]{ i=index($0,"="); if(substr($0,1,6)!="grant."||!i)next; split(substr($0,1,i-1),k,"."); v=substr($0,i+1); g[k[2],k[3]]=v; if(k[3]=="actor")num[v]=k[2]; next }
 FILENAME==ARGV[2]{ if($0~/^#/||$0!~/^(job|departmenthead\|)/)next; split($0,f,"|"); if(f[1]=="departmenthead"){ n=split(f[7],e,";"); for(i=1;i<=n;i++)if(e[i]~/=(.*,)?m34:activity_/){ split(e[i],b,"="); hoda=b[1]; hodp=b[2] } next } sub_[f[1]]=f[3]; label[f[1]]=f[2]; ent[f[1]]=f[7]; next }
 /^#/||NF==0{ next }
 function row(head,aud,perms){ printf "%s{\"code\":\"%s\",\"category\":\"%s\",\"name_en\":\"%s\",\"name_fr\":\"%s\",\"menu_key\":\"%s\",\"password_only\":%s,\"clinical_steps\":\"%s\",\"patient_scope\":%s,\"head\":%s,\"audience\":\"%s\",\"permissions\":\"%s\"}\n",
   (rows++?",":""),c[2],c[3],c[4],c[5],c[1],(c[6]=="1"?"true":"false"),c[7],scope,head,aud,perms }
 # The rights of one account, per service, in A. The clinical service reads its own roster, so its list comes from there.
 function rights(key,A,  n,i,e,b,m){ split("",A); n=split(ent[key],e,";"); for(i=1;i<=n;i++){ split(e[i],b,"="); if(b[1]!="")A[b[1]]=b[2] }
   m=num[sub_[key]]; if(m!=""&&g[m,"revoked"]!="true")A["medicuria-synthetic-clinical"]=g[m,"capabilities"] }
 { split($0,c,"|"); if(!(c[1] in sub_)){ print "job access: no job account " c[1] > "/dev/stderr"; bad=1; exit 1 }
   m=num[sub_[c[1]]]; scope=(m!=""&&g[m,"patients"]!="")?"true":"false"
   rights(c[1],J); for(a in J)row("false",a,J[a])
   told=(hoda==""||J[hoda]~/m34:activity_/)?1:0
   if((c[1] "2") in sub_&&label[c[1] "2"]~/department head$/){ rights(c[1] "2",H)
     for(a in H){ split("",has); n=split(J[a],p,","); for(i=1;i<=n;i++)has[p[i]]=1
       more=""; n=split(H[a],p,","); for(i=1;i<=n;i++)if(p[i]!=""&&!(p[i] in has))more=more (more==""?"":",") p[i]
       if(a==hoda&&!told){ if((","more ",")!~(","hodp","))more=more (more==""?"":",") hodp; told=1 }
       if(more!=""||!(a in J))row("true",a,more) } }
   if(!told)row("true",hoda,hodp) }
 END{ if(bad)exit 1 }
' "$ROSTER" "$PERSONAS" "$CAT"
echo "]\$jobs\$::jsonb,'medicuria-synthetic-operations','medicuria-synthetic-clinical') AS jobs_installed;"
printf "INSERT INTO medicuria_identity.permission_catalog(cell_id,permission) VALUES('%s','programmes:followup:read'),('%s','programmes:followup:command'),('%s','m17:restricted_specialty') ON CONFLICT(cell_id,permission) DO NOTHING;\n" "$CELL" "$CELL" "$CELL"
# The same for the rights that access_decisions_v1.sql lets an administrator give to a job of the hospital's choice: who reviews access, evidence exports,
# holds, disposal and erasures, and who reads module competency.
for p in m33:access_review m34:export_review m34:hold_read m34:hold_place m34:hold_rescind m34:retention_review m34:manifest_read m32:read m32:erasure_review m30:governance_read; do
  printf "INSERT INTO medicuria_identity.permission_catalog(cell_id,permission) VALUES('%s','%s') ON CONFLICT(cell_id,permission) DO NOTHING;\n" "$CELL" "$p"
done
