"""Static source/SQL contract checks; no SQL parsing or DB execution is claimed."""
import re, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'services/specialty-core'
JAVA=BASE/'src/main/java/org/medicuria/specialty/install'
SQL=BASE/'db/migration/V106__m17_typed_record_boundary.sql'
class Contracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sql=SQL.read_text();cls.jdbc=(JAVA/'JdbcTypedRecordStore.java').read_text();cls.service=(JAVA/'TypedRecordService.java').read_text();cls.installer=(JAVA/'PackageInstaller.java').read_text()
    def test_append_columns(self):
        cols=re.search(r'String columns="([a-z0-9_,]+)";',self.jdbc).group(1).split(',')
        self.assertEqual(len(cols),20);self.assertEqual(len(set(cols)),20)
        table=self.sql.split('CREATE TABLE medicuria_specialty.typed_clinical_records (',1)[1].split(');',1)[0]
        for col in cols:self.assertRegex(table,rf'\b{col}\s+(uuid|varchar|integer|text|timestamptz)\b')
        self.assertNotIn('recorded_at',cols)
    def test_no_automatic_permissions(self):
        self.assertNotRegex(self.sql,r'(?m)^\s*GRANT\s+')
        self.assertNotRegex(self.sql,r'(?im)^\s*CREATE\s+ROLE')
        self.assertIn('FROM PUBLIC,medicuria_specialty_runtime;',self.sql)
    def test_no_legacy_rewrites(self):
        self.assertEqual(re.findall(r'CREATE TABLE\s+([\w.]+)',self.sql),['medicuria_specialty.typed_episode_bindings','medicuria_specialty.typed_clinical_records'])
        self.assertNotRegex(self.sql,r'ALTER TABLE medicuria_specialty\.(episodes|pathways|package_activations|assessments)\b')
        self.assertNotRegex(self.sql,r'\bDROP\s+(TABLE|TRIGGER|CONSTRAINT)\b')
    def test_scope_and_rls(self):
        for t in ['typed_episode_bindings','typed_clinical_records']:
            for a in ['ENABLE','FORCE']:self.assertIn(f'ALTER TABLE medicuria_specialty.{t} {a} ROW LEVEL SECURITY',self.sql)
        self.assertIn("session_user<>'medicuria_specialty_typed_writer'",self.sql)
        self.assertIn("session_user<>'medicuria_specialty_typed_commissioner'",self.sql)
    def test_scope_binding(self):
        for f in ['e.patient_ref<>NEW.patient_ref','e.package_code<>NEW.package_code','d.definition_sha256<>NEW.definition_sha256','d.definition_revision<>NEW.definition_revision','b.episode_id<>NEW.episode_id','b.activation_ref<>NEW.activation_ref','b.definition_sha256<>NEW.definition_sha256']:
            self.assertIn(f,self.sql)
    def test_command_and_revision_uniqueness(self):
        for f in ['UNIQUE(cell_id,facility_id,actor_id,command_id)','UNIQUE(cell_id,facility_id,binding_id,stage,content_revision)','UNIQUE(cell_id,facility_id,episode_id)','NEW.content_revision::bigint<>last_revision::bigint+1']:
            self.assertIn(f,self.sql)
    def test_correction_lineage(self):
        self.assertIn('FOREIGN KEY(cell_id,facility_id,binding_id,stage,supersedes_id)',self.sql)
        self.assertIn('UNIQUE(cell_id,facility_id,binding_id,stage,supersedes_id)',self.sql)
        self.assertIn('prior>=NEW.content_revision',self.sql)
        self.assertIn('m17_typed_correction_target_denied',self.sql)
    def test_stage_gate_and_episode_lock(self):
        self.assertIn("e.status='TREATMENT_FOLLOWUP' OR (e.status='ASSESSED' AND NEW.stage='ASSESSMENT')",self.sql)
        self.assertIn('FOR SHARE;',self.sql)
        self.assertIn('typed_episode_stage_denied',self.service)
    def test_digest_and_exact_request(self):
        self.assertIn("request_sha256=encode(sha256(convert_to(request_utf8,'UTF8')),'hex')",self.sql)
        for f in ['commandId','episodeRef','patientRef','definitionDigest','stage','expectedContentRevision','supersedesId','correctionReason','packageCode','definitionRevision']:
            self.assertIn(f,self.sql)
    def test_immutable_history(self):
        self.assertIn('BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_specialty.typed_episode_bindings',self.sql)
        self.assertIn('BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_specialty.typed_clinical_records',self.sql)
    def test_time_checks(self):
        for f in ["recorded_at-authority_checked_at<=interval '30 seconds'","authority_valid_until<=authority_checked_at+interval '30 seconds'","recorded_at<authority_valid_until","DEFERRABLE INITIALLY DEFERRED","clock_timestamp()>=NEW.authority_valid_until"]:
            self.assertIn(f,self.sql)
    def test_audit_minimum_metadata(self):
        self.assertIn('INSERT INTO medicuria_specialty.audit_events',self.sql);self.assertIn('INSERT INTO medicuria_specialty.outbox',self.sql)
        self.assertIn("jsonb_build_object('id',NEW.id,'revision',NEW.content_revision)",self.sql)
        self.assertIn('AFTER INSERT ON medicuria_specialty.typed_clinical_records',self.sql)
    def test_fence_coverage(self):
        self.assertIn('m39_attach_cell_write_fence()',self.sql);self.assertIn('m39_unfenced_tables()',self.sql)
    def test_lock_key_parity(self):
        self.assertIn("concat_ws('|','m17typed-stream',NEW.cell_id,NEW.facility_id,NEW.episode_id,NEW.stage),17",self.sql)
        self.assertIn('lock(key("m17typed-stream",episode.toString(),stage))',self.jdbc)
        self.assertLess(self.service.index('tx.lockCommand(request.commandId())'),self.service.index('tx.lockStream(request.episode(),request.stage())'))
    def test_receipt_no_payload(self):
        metadata=re.search(r'String META="([a-z0-9_,]+)";',self.jdbc).group(1)
        self.assertNotIn('request_utf8',metadata);self.assertNotIn('definition_utf8',metadata)
        self.assertIn('typed_idempotency_collision',self.service);self.assertIn('typed_receipt_denied',self.service)
    def test_fail_closed_and_mandatory_compiler(self):
        self.assertIn('UNCOMMISSIONED_RECORDS=',self.service)
        self.assertIn('NO_INVENTORY',self.installer)
        self.assertLess(self.installer.index('TypedDefinition.compileForAdmission(request,reviewSource)'),self.installer.index('Receipt installed=tx.appendInactive'))
        self.assertIn('typed_inventory_not_commissioned',self.installer)
        self.assertNotIn('@RestController',self.service);self.assertNotIn('@Service',self.jdbc)
if __name__=='__main__':unittest.main(verbosity=2)
