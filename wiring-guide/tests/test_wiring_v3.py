"""Self-contained synthetic fixture tests. They do not run MEDICURIA's real services."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "tools" / "wiring_v3.py"
COUNTS = [6,5,5,7,5,5,5,7,5,5,9,7,7,6,6,5,28,9,7,6,6,5,5,6,5,4,5,5,4,5,6,5,7,5,6,5,4,5,5,6]


def write(p, value):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(value), encoding="utf-8")


class WiringV3Tests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        mids = [f"M{i:02d}" for i in range(1, 41)]
        self.assertEqual(sum(COUNTS), 249)
        modules = [{"id": m, "fileStem": "patient-portal" if m == "M18" else m} for m in mids]
        screens = []; navs = []
        for module, count in zip(mids, COUNTS):
            for i in range(1, count+1):
                sid = f"{module}-S{i:02d}"
                route = "/portal/patient" if sid == "M18-S01" else "/workforce/revenue/billing#S01" if sid == "M19-S01" else f"/workforce/clinical/{sid}"
                screens.append({"id": sid, "module": module, "name": sid, "primary_action": "Open"})
                navs.append({"id": sid, "route": route})
        shared = [{"id": f"G-S{i:02d}", "module": "SHARED", "name": f"Shared {i}", "primary_action": "Open"} for i in range(1,13)]
        screens = shared + screens
        shnav = [{"id": s["id"], "route": f'/workforce/clinical/{s["id"]}'} for s in shared]
        write(self.root/"registers/canonical-screens.json", {"screen_register": screens})
        write(self.root/"registers/canonical-modules.json", {"module_register": modules})
        write(self.root/"apps/web/lib/app-shell/catalog.json", {"shared":{"screens":shnav},"groups":[{"modules":[{"screens":navs}]}]})
        flows = [{"id": f"W{i:02d}", "ids": ["M01-S01","M02-S01"]} for i in range(1,15)]
        write(self.root/"registers/ui-cross-module-workflow-14.json", {"flows":flows})
        (self.root/"apps/web/app/workforce/clinical/[screenId]").mkdir(parents=True, exist_ok=True)
        (self.root/"apps/web/app/workforce/clinical/[screenId]/page.tsx").write_text("export default function Page(){}")

    def call(self,*args):
        return subprocess.run([sys.executable,str(SCRIPT),'--repo',str(self.root),*args],capture_output=True,text=True)

    def test_full_structural_inventory_preserves_existing(self):
        x=self.call('scaffold'); self.assertEqual(x.returncode,0,x.stderr)
        y=self.call('audit','--mode','structure'); self.assertEqual(y.returncode,0,y.stdout+y.stderr)
        obj=json.loads(y.stdout)
        self.assertEqual(obj['screensInspected'],261)
        self.assertEqual(obj['modulesInspected'],41)
        self.assertEqual(obj['result'],'SCHEMA_PASS_NOT_COMPLETION')
        again=self.call('scaffold');self.assertIn('PRESERVED_EXISTING',again.stdout)

    def test_proof_rejects_unverified(self):
        self.call('scaffold')
        p=self.call('audit','--mode','proof','--module','M01')
        self.assertNotEqual(p.returncode,0)
        self.assertIn('not verified',p.stdout)

    def test_route_drift_is_rejected(self):
        self.call('scaffold')
        p=self.root/'wiring-guide/manifests/patient-portal.json'
        d=json.loads(p.read_text());d['screens'][0]['route']='/workforce/clinical/M18-S01'
        write(p,d)
        res=self.call('audit','--mode','structure','--module','M18')
        self.assertNotEqual(res.returncode,0)
        self.assertIn('navigation route differs',res.stdout)

    def test_browser_gate_rejects_blocked(self):
        p=self.root/'blocked.json'
        write(p,{'steps':2,'failed':0,'blocked':1,'results':[{'id':'M01','lang':'en','status':'PASS'}, {'id':'M01','lang':'fr','status':'BLOCKED'}]})
        r=self.call('e2e-gate','--summary',str(p),'--required','M01')
        self.assertNotEqual(r.returncode,0);self.assertIn('blocked browser steps',r.stdout)

    def test_browser_gate_accepts_only_reported_steps_not_module(self):
        p=self.root/'ok.json'
        write(p,{'steps':2,'failed':0,'blocked':0,'results':[{'id':'M01','lang':'en','status':'PASS'},{'id':'M01','lang':'fr','status':'PASS'}]})
        r=self.call('e2e-gate','--summary',str(p),'--required','M01')
        self.assertEqual(r.returncode,0,r.stdout)
        self.assertIn('BROWSER_STEP_GATE_NOT_FULL_SCREEN_PROOF',r.stdout)

if __name__=='__main__': unittest.main()