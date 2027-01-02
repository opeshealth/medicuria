"""Every INSERT written in the Java services names as many columns as it gives values. A miscounted one compiles, and then fails each time it runs:
goods receipt, a new imaging machine, a new supplier category and the list of critical imaging findings were broken this way."""
import pathlib
import re

ROOT=pathlib.Path(__file__).resolve().parents[1]


def split(t):
    d=0;q=False;o=[];c=''
    for ch in t:
        if ch=="'": q=not q
        if not q:
            if ch in '([': d+=1
            if ch in ')]': d-=1
            if ch==',' and d==0: o.append(c);c='';continue
        c+=ch
    return o+[c]
def close(t,i):
    d=0;q=False
    for j in range(i,len(t)):
        ch=t[j]
        if ch=="'": q=not q
        if q: continue
        if ch=='(': d+=1
        elif ch==')':
            d-=1
            if d==0: return j


def test_every_insert_has_as_many_values_as_columns():
    n=0;wrong=[]
    for f in sorted(ROOT.glob('services/*/src/main/**/*.java')):
        t=f.read_text(encoding='utf-8')
        # "INSERT INTO "+S+"table(": the schema is a constant; read as one text, or every insert of such a service is skipped.
        t=re.sub(r'INSERT INTO "[ \t]*\+[ \t]*[A-Za-z][\w.]*[ \t]*\+[ \t]*"','INSERT INTO x.',t)
        for m in re.finditer(r'"(?:\\.|[^"\\\n])*"(?:\s*\+\s*"(?:\\.|[^"\\\n])*")*',t):
            if 'INSERT INTO' not in m.group(0): continue
            lit=''.join(re.findall(r'"((?:\\.|[^"\\\n])*)"',m.group(0)))
            for k in re.finditer(r'INSERT INTO [\w.]+(?: AS \w+)?\s*\(',lit,re.I):
                i=k.end()-1;j=close(lit,i)
                if j is None: continue
                cols=split(lit[i+1:j]);r=lit[j+1:]
                v=re.match(r'\s*(?:OVERRIDING \w+ VALUE\s*)?VALUES\s*\(',r,re.I);kind='values'
                if v:
                    e=close(r,v.end()-1)
                    if e is None: continue
                    vals=split(r[v.end():e])
                else:
                    v=re.match(r'\s*SELECT\s',r,re.I)
                    if not v: continue
                    body=r[v.end():];d=0;q=False;e=None
                    for x,ch in enumerate(body):
                        if ch=="'": q=not q
                        if q: continue
                        if ch=='(': d+=1
                        if ch==')': d-=1
                        if d==0 and re.match(r'\s(FROM|WHERE)\s',body[x:x+8]): e=x;break
                    if e is None or re.match(r'DISTINCT|\*',body): continue
                    vals=split(body[:e]);kind='select'
                n+=1
                if len(cols)!=len(vals): wrong.append(f'{f.relative_to(ROOT).as_posix()}:{t.count(chr(10),0,m.start())+1}: {len(cols)} columns, {len(vals)} values ({kind})')
    assert n>900,f"only {n} inserts were found: the reader no longer understands the code"
    assert not wrong,"\n".join(wrong)


if __name__ == "__main__":
    test_every_insert_has_as_many_values_as_columns()
    print("PASS every INSERT has as many values as columns")
