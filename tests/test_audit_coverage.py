"""tools/verify_audit_coverage.py: the repository passes, and a trail nobody accounted for fails."""
from pathlib import Path
import sys, unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import verify_audit_coverage as v

BODY = ' event_id uuid,\n cell_id uuid,\n facility_id uuid,\n actor_id uuid NOT NULL,\n action text,\n occurred_at timestamptz'
SOURCE = {'key': 'a.b', 'service': 's', 'table': 'x.done_events', 'eventId': 'event_id', 'actor': 'actor_id', 'action': 'action', 'occurredAt': 'occurred_at'}

def run(found, sources=(), excluded=None, listed=None):
    return v.check(found, {'defaults': {'scopeColumns': ['cell_id', 'facility_id']}, 'sources': list(sources), 'excluded': excluded or {}}, {'tables': listed or {}})

class AuditCoverage(unittest.TestCase):
    def test_the_repository_is_covered(self):
        self.assertEqual(v.main(), 0)

    def test_a_new_trail_needs_a_source_or_a_reason(self):
        found = {'x.done_events': BODY}
        self.assertEqual(len(run(found)), 1)
        self.assertEqual(run(found, [SOURCE]), [])
        self.assertEqual(run(found, excluded={'x.done_events': 'reason'}), [])
        self.assertEqual(run(found, listed={'x.done_events': {'notATrail': 'a reason that is long enough'}}), [])
        self.assertEqual(len(run(found, listed={'x.done_events': {'notATrail': 'short'}})), 1)

    def test_a_table_without_a_person_is_no_trail(self):
        self.assertEqual(run({'x.done_events': ' event_id uuid'}), [])

    def test_recorded_elsewhere_must_lead_to_the_central_log(self):
        found = {'x.done_events': BODY, 'x.case_steps': BODY}
        listed = {'x.case_steps': {'recordedIn': 'x.done_events'}}
        self.assertEqual(run(found, [SOURCE], listed=listed), [])
        self.assertTrue(any('neither' in p for p in run(found, listed=listed)))

    def test_a_source_names_real_columns(self):
        self.assertEqual(len(run({'x.done_events': BODY}, [dict(SOURCE, actor='nobody')])), 1)

if __name__ == '__main__':
    unittest.main()
