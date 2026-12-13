# MEDICURIA v0.42.0

3/50 requested batches verified (6%); 47/50 not completed (94%).

B0045 repaired preexisting Java test reference. B0046 introduced scoped row-locked transactional transition. B0047 added mocked JDBC positive/negative tests.

javac all scheduling sources: pass
AppointmentTransitionMutationTest: pass
AppointmentTransactionalTransitionTest: pass

Live database, RLS, auth, clinical safety and full UI acceptance remain unverified. Next: P06-B0048.
