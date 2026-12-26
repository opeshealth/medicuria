#!/usr/bin/perl
# What each migration of one service must have left in its database, as one read-only query. Used by deploy.sh on the first run of a stack that has no
# list of applied migrations: before anything is taken as applied, every file must be proved.
#   perl baseline-proof.pl <db folder of the release that runs now>  prints SQL: one row per file "<file>|<state>|<objects missing>"
#   state: ok, MISSING, or unproved (the file only changes rows, or makes nothing that is still there: the script lists these for a person to know)
# The files are read in the order they are applied. An object counts for the file that made it first, as long as no later file drops or renames it. A
# function counts for the last file that wrote its body, and the stored body must be that one. Grants count when nothing else in the file does.
use strict; use warnings;
my $db=shift or die "usage: baseline-proof.pl <db folder>\n";
my @files;
for my $k (['migration','V'],['runtime-authority','R']) {
  opendir(my $d,"$db/$k->[0]") or next;
  push @files, map {"$k->[0]/$_"} sort {num($a)<=>num($b) or $a cmp $b} grep {/^$k->[1]\d+.*\.sql$/} readdir $d;
}
sub num { $_[0]=~/^[VR](\d+)/; $1 }
die "no migrations in $db\n" unless @files;
my $W='(?:"[^"]+"|[A-Za-z_][\w\$]*)'; my $Q="$W(?:\\s*\\.\\s*$W)?"; my (%made,%body,%acl);
sub name { my $n=shift; $n=~s/\s+//g; $n=~s/"//g; $n=lc $n; $n=~s/^public\.//; $n }
sub base { my $n=name(shift); $n=~s/^.*\.//; $n }
sub gone { my $re=shift; for (keys %made) { delete $made{$_} if /$re/ } }
sub made { my ($f,@k)=@_; my $k=join('|',@k); $made{$k}//=$f }
for my $f (@files) {
  open(my $h,'<:raw',"$db/$f") or die "cannot read $db/$f\n"; my $s=do{local $/;<$h>}; close $h; $s=~s/\r//g; $s=~s/^\xEF\xBB\xBF//;
  # Bodies and texts are taken out first, so a word in a comment or a message is never read as a statement.
  my (@b,$o); $o='';
  while ($s=~/\G(?:(--[^\n]*)|(\/\*.*?\*\/)|(\$(\w*)\$(.*?)\$\4\$)|('(?:[^']|'')*')|(.))/gs) {
    if (defined $3) { push @b,$5; $o.=" \x01".$#b."\x01 " } elsif (defined $6) { push @b,substr($6,1,-1); $o.=" \x02".$#b."\x02 " } elsif (defined $7) { $o.=$7 } else { $o.=' ' }
  }
  for my $t (split /;/,$o) {
    $t=~s/\s+/ /g; $t=~s/^ //;
    if ($t=~/^DO\b.*?[\x01\x02](\d+)[\x01\x02]/i) {   # a block that drops something it names in full
      my $x=$b[$1]; $x=~s/--[^\n]*//g;
      while ($x=~/DROP\s+(TABLE|FUNCTION|TRIGGER|POLICY|CONSTRAINT|INDEX|VIEW|COLUMN)\s+(?:IF\s+EXISTS\s+)?($Q)/gi) { my $n=base($2); gone(qr/\|\Q$n\E$/) }
      while ($x=~/pg_get_functiondef\(\s*'($Q)/gi) { my $n=name($1); if (my $w=delete $body{$n}) { made($w->[0],'function',$n) } }   # its text is changed in place
      while ($x=~/EXECUTE\s+'CREATE OR REPLACE FUNCTION\s+($Q)\s*\(/gi) { my $n=name($1); if (my $w=delete $body{$n}) { made($w->[0],'function',$n) } }   # written again from what the database holds (V1500)
      next;
    }
    if ($t=~/^CREATE (?:UNLOGGED )?TABLE (?:IF NOT EXISTS )?($Q)/i) { made($f,'table',name($1)) }
    elsif ($t=~/^CREATE (?:OR REPLACE )?(?:MATERIALIZED )?VIEW (?:IF NOT EXISTS )?($Q)/i) { made($f,'table',name($1)) }
    elsif ($t=~/^CREATE (?:OR REPLACE )?(?:FUNCTION|PROCEDURE) ($Q) ?\(/i) { my $n=name($1); next if $n=~/^pg_temp/; if ($t=~/\bAS ?[\x01\x02](\d+)[\x01\x02]/i) { $body{$n}=[$f,$b[$1]] } else { made($f,'function',$n) } }
    elsif ($t=~/^CREATE SCHEMA (?:IF NOT EXISTS )?($W)/i) { made($f,'schema',name($1)) }
    elsif ($t=~/^CREATE (?:UNIQUE )?INDEX (?:CONCURRENTLY )?(?:IF NOT EXISTS )?($W) ON (?:ONLY )?($Q)/i) { made($f,'index',name($2),name($1)) }
    elsif ($t=~/^CREATE (?:OR REPLACE )?(?:CONSTRAINT )?TRIGGER ($W) .*? ON ($Q)/i) { made($f,'trigger',name($2),name($1)) }
    elsif ($t=~/^CREATE POLICY ($W) ON ($Q)/i) { made($f,'policy',name($2),name($1)) }
    elsif ($t=~/^DROP (TABLE|VIEW|MATERIALIZED VIEW) (?:IF EXISTS )?(.*)/i) { for (split /,/,$2) { /($Q)/ or next; my $n=name($1); gone(qr/^\w+\|\Q$n\E(?:\||$)/) } }
    elsif ($t=~/^DROP (?:FUNCTION|PROCEDURE) (?:IF EXISTS )?(.*)/i) { my $l=$1; $l=~s/\([^)]*\)//g; for (split /,/,$l) { /($Q)/ or next; my $n=name($1); delete $body{$n}; delete $made{"function|$n"} } }
    elsif ($t=~/^DROP INDEX (?:CONCURRENTLY )?(?:IF EXISTS )?($Q)/i) { my $n=base($1); gone(qr/^index\|.*\|\Q$n\E$/) }
    elsif ($t=~/^DROP (TRIGGER|POLICY) (?:IF EXISTS )?($W) ON ($Q)/i) { delete $made{lc($1).'|'.name($3).'|'.name($2)} }
    elsif ($t=~/^ALTER TABLE (?:IF EXISTS )?(?:ONLY )?($Q) (.*)/i) {
      my ($tb,$a)=(name($1),$2);
      if ($a=~/^RENAME TO ($W)/i) { gone(qr/^\w+\|\Q$tb\E(?:\||$)/); next }
      if ($a=~/^RENAME (CONSTRAINT|COLUMN)? ?($W) TO/i) { my $n=name($2); gone(qr/^(?:column|constraint)\|\Q$tb\E\|\Q$n\E$/); next }
      1 while $a=~s/\([^()]*\)/ /g;                   # types, checks and defaults hold commas
      for my $p (split /,/,$a) {
        if ($p=~/^ ?ADD CONSTRAINT ($W)/i) { made($f,'constraint',$tb,name($1)) }
        elsif ($p=~/^ ?DROP CONSTRAINT (?:IF EXISTS )?($W)/i) { delete $made{"constraint|$tb|".name($1)} }
        elsif ($p=~/^ ?DROP (?:COLUMN )?(?:IF EXISTS )?($W)/i) { my $n=name($1); delete $made{"column|$tb|$n"} }
        elsif ($p=~/^ ?ADD (?!CHECK|PRIMARY|UNIQUE|FOREIGN|EXCLUDE|CONSTRAINT)(?:COLUMN )?(?:IF NOT EXISTS )?($W)/i) { made($f,'column',$tb,name($1)) }
      }
    }
    elsif ($t=~/^(GRANT|REVOKE) ([\w ,]+?)(?: ?\(([^)]*)\))? ON (?:TABLE )?($Q(?: ?, ?$Q)*) (?:TO|FROM) ($W) ?$/i) {
      my ($g,$p,$c,$l,$r)=(uc $1,uc $2,$3,$4,name($5)); next if $r eq 'public' or $p!~/^(?:(?:SELECT|INSERT|UPDATE|DELETE) ?,? ?)+$/;
      for my $x (split /,/,$l) { my $n=name($x); for my $v (split / ?, ?/,$p) {
        if ($g eq 'REVOKE') { delete $acl{$_} for grep {/^\Q$r|$n|$v\E\|/} keys %acl } else { $acl{"$r|$n|$v|".(defined $c ? name((split /,/,$c)[0]) : '')}//=$f } } }
    }
    elsif ($t=~/^REVOKE\b/i) { if ($t=~/ ON (?:TABLE )?($Q) FROM ($W)/i) { my ($n,$r)=(name($1),name($2)); delete $acl{$_} for grep {/^\Q$r|$n|\E/} keys %acl } }
  }
}
my %proof; push @{$proof{$made{$_}}},$_ for sort keys %made; push @{$proof{$body{$_}[0]}},"body|$_" for sort keys %body;
my %has=map {$_=>1} keys %proof; for (sort keys %acl) { push @{$proof{$acl{$_}}},"grant|$_" unless $has{$acl{$_}} }
sub q { my $x=shift; $x=~s/'/''/g; "'$x'" }
sub rel { "to_regclass(".main::q($_[0]).")" }
my @rows; my $i=0;
for my $f (@files) {
  $i++; my @c;
  for my $k (@{$proof{$f}||[]}) {
    my ($t,@n)=split /\|/,$k,-1; my $x;
    if ($t eq 'table') { $x=rel($n[0]).' IS NOT NULL' }
    elsif ($t eq 'schema') { $x='to_regnamespace('.main::q($n[0]).') IS NOT NULL' }
    elsif ($t eq 'function') { $x='EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE '.fn($n[0]).')' }
    elsif ($t eq 'body') { my $b=$body{$n[0]}[1]; $x='EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE '.fn($n[0]).' AND replace(p.prosrc,chr(13),\'\')='.main::q($b).')' }
    elsif ($t eq 'column') { $x='EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='.rel($n[0]).' AND attname='.main::q($n[1]).' AND NOT attisdropped)' }
    elsif ($t eq 'index') { my $s=$n[0]=~/^(.*)\./ ? "$1." : ''; $x=rel($s.$n[1]).' IS NOT NULL' }
    elsif ($t eq 'trigger') { $x='EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='.rel($n[0]).' AND tgname='.main::q(substr($n[1],0,63)).')' }
    elsif ($t eq 'policy') { $x='EXISTS(SELECT 1 FROM pg_policy WHERE polrelid='.rel($n[0]).' AND polname='.main::q(substr($n[1],0,63)).')' }
    elsif ($t eq 'constraint') { $x='EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='.rel($n[0]).' AND conname='.main::q(substr($n[1],0,63)).')' }
    else { my ($r,$o,$p,$c)=@n; my $w='(SELECT oid FROM pg_roles WHERE rolname='.main::q($r).')';
      $x=$c eq '' ? "has_table_privilege($w,".rel($o).",'$p')" : "has_column_privilege($w,".rel($o).','.main::q($c).",'$p')" }
    push @c,'('.main::q(join(' ',$t eq 'body'?'function':$t,grep {$_ ne ''} @n)).",COALESCE($x,false))";
  }
  push @rows, @c ? "SELECT $i,".main::q($f).",CASE WHEN bool_and(k) THEN 'ok' ELSE 'MISSING' END,COALESCE(string_agg(o,', ') FILTER(WHERE NOT k),'') FROM (VALUES ".join(',',@c).') v(o,k)'
    : "SELECT $i,".main::q($f).",'unproved',''";
}
sub fn { my $n=shift; my $s='public'; $s=$1 if $n=~s/^(.*)\.//; 'n.nspname='.main::q($s).' AND p.proname='.main::q(substr($n,0,63)) }
print "SET client_encoding='UTF8';\nSET default_transaction_read_only=on;\n$_;\n" for join(";\n",@rows);
