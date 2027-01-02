import assert from "node:assert/strict";
import test from "node:test";
import {upstream} from "./patient-route.ts";
const P="00000000-0000-4000-8000-000000000001",q=(s="")=>new URLSearchParams(s);
test("only the fixed addresses pass",()=>{
 assert.equal(upstream(["patients",P],q()),"/api/v1/clinical/former-records/patients/"+P);
 assert.equal(upstream(["patients",P,"laboratory"],q("after=2026-01-02T03:04:05Z_"+P)),"/api/v1/clinical/former-records/patients/"+P+"/laboratory?after=2026-01-02T03%3A04%3A05Z_"+P);
 assert.equal(upstream(["laboratory"],q("from=2026-01-01&to=2026-01-31")),"/api/v1/clinical/former-records/laboratory?from=2026-01-01&to=2026-01-31");
 for(const [s,x] of [[["patients","x"],""],[["patients",P,"money"],""],[["patients",P],"after=1"],[["laboratory"],""],[["laboratory"],"from=2026-01-01&to=x"],[["laboratory",P],"from=2026-01-01&to=2026-01-02"],[[],""],[["patients",P,"visit","x"],""]] as [string[],string][])
  assert.equal(upstream(s,q(x)),null,s.join("/")+"?"+x);
});
