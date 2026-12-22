"""UI renderer checks with synthetic in-memory personas; no issuer sessions or real credentials."""
import json
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "deploy/synthetic/oidc-issuer/Issuer.java"

class Forms(HTMLParser):
    def __init__(self):
        super().__init__(); self.forms=[]; self.buttons=[]; self.current=None
    def handle_starttag(self, tag, attrs):
        values=dict(attrs)
        if tag=="form": self.current={"attributes":values,"hidden":{}}; self.forms.append(self.current)
        if tag=="input" and values.get("type")=="hidden": self.current["hidden"][values["name"]]=values.get("value", "")
        if tag=="button": self.buttons.append(values)

class PickerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory(prefix="medicuria-issuer-ui-")
        cls.work=Path(cls.temp.name)
        home=os.environ.get("JAVA_HOME", "")
        javac=Path(home)/"bin/javac.exe" if home else None
        if not javac or not javac.is_file(): javac=shutil.which("javac")
        if not javac: raise RuntimeError("JDK 25 is required; set JAVA_HOME")
        java=Path(javac).parent/("java.exe" if os.name=="nt" else "java")
        harness=r"""
import java.lang.reflect.*;import java.util.*;
public final class PickerProbe {
 public static void main(String[] args)throws Exception {
  Class<?> type=Class.forName("Issuer"),persona=Class.forName("Issuer$Persona");
  var constructor=persona.getDeclaredConstructor(String.class,String.class,String.class,String.class,String.class,String.class,Map.class);constructor.setAccessible(true);
  Map<String,Object> values=new LinkedHashMap<>();
  var keys=new ArrayList<>(List.of("clinician","nurseplanner","pharmacist","labtech","billing","itadmin"));
  for(int i=0;i<61;i++)keys.add("other"+i);
  for(String key:keys)values.put(key,constructor.newInstance(key,"SYNTHETIC "+key,"fixture-subject","fixture-tenant","fixture-facility","fixture-cell",Map.of("fixture-audience",List.of("fixture-read"))));
  var issuer=type.getDeclaredField("issuer");issuer.setAccessible(true);issuer.set(null,"https://issuer.invalid");
  var personas=type.getDeclaredField("personas");personas.setAccessible(true);personas.set(null,values);
  var render=type.getDeclaredMethod("accountPicker",Map.class);render.setAccessible(true);
  Map<String,String> query=new LinkedHashMap<>();query.put("client_id","fixture-client");query.put("redirect_uri","https://web.invalid/callback");query.put("state","<fixture&state\"safe>");query.put("code_challenge","fixture-challenge");query.put("code_challenge_method","S256");query.put("response_type","code");
  System.out.print(render.invoke(null,query));
 }
}
"""
        (cls.work/"PickerProbe.java").write_text(harness, encoding="utf-8")
        subprocess.run([str(javac),"-encoding","UTF-8","-d",str(cls.work),str(SOURCE),str(cls.work/"PickerProbe.java")],check=True,capture_output=True,text=True)
        cls.html=subprocess.check_output([str(java),"-Dstdout.encoding=UTF-8","-cp",str(cls.work),"PickerProbe"],text=True,encoding="utf-8")
        cls.parsed=Forms();cls.parsed.feed(cls.html)
    @classmethod
    def tearDownClass(cls): cls.temp.cleanup()
    def test_six_featured_existing_personas_and_every_other_account(self):
        self.assertEqual(len(self.parsed.forms),67)
        self.assertEqual([b["data-persona"] for b in self.parsed.buttons[:6]],["clinician","nurseplanner","pharmacist","labtech","billing","itadmin"])
        self.assertIn("<details>",self.html)
        self.assertIn("More existing accounts",self.html)
    def test_exact_post_and_pkce_fields_preserved_and_escaped(self):
        for form in self.parsed.forms:
            self.assertEqual(form["attributes"],{"method":"post","action":"https://issuer.invalid/authorize"})
            self.assertEqual(form["hidden"]["state"],'<fixture&state"safe>')
            self.assertEqual(form["hidden"]["code_challenge"],"fixture-challenge")
            self.assertEqual(form["hidden"]["code_challenge_method"],"S256")
            self.assertEqual(form["hidden"]["redirect_uri"],"https://web.invalid/callback")
        self.assertNotIn('<fixture&state"safe>',self.html)
    def test_truthful_bilingual_scope_and_readable_styles(self):
        for label in ["Doctor","Médecin","Nurse","Personnel infirmier","Pharmacist","Pharmacien","Laboratory technician","Technicien de laboratoire","Accountant","Comptable","Platform administrator","Administration de la plateforme","Read-only service health, backups and recovery","Shared job accounts","Comptes de poste partagés"]:
            self.assertIn(label,self.html)
        self.assertIn("font:20px/1.5",self.html)
        self.assertIn(".account strong{font-size:20px",self.html)
        self.assertIn('name="viewport"',self.html)
        self.assertNotIn("Hospital administrator",self.html)
        self.assertNotIn("<script",self.html)
    def test_authentication_and_token_security_source_unchanged(self):
        baseline=subprocess.check_output(["git","show","HEAD:deploy/synthetic/oidc-issuer/Issuer.java"],cwd=ROOT,text=True,encoding="utf-8")
        current=SOURCE.read_text(encoding="utf-8")
        tail="  /** The single-use, PKCE-bound authorization code"
        self.assertEqual(current[current.index(tail):],baseline[baseline.index(tail):])
        post='    if (!m.equals("POST"))'
        end='  /** The single-use, PKCE-bound authorization code'
        self.assertEqual(current[current.index(post):current.index(end)],baseline[baseline.index(post):baseline.index(end)])
        prefix='      StringBuilder h = new StringBuilder("<!doctype html>'
        current_prefix=current[:current.index('  /** Presentation only:')]
        original_prefix=baseline[:baseline.index('  /** Presentation only:')] if '  /** Presentation only:' in baseline else baseline[:baseline.index('  private static void authorize(')]
        self.assertEqual(current_prefix.rstrip(),original_prefix.rstrip())

if __name__=="__main__": unittest.main()
