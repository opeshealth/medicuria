# Shared by secrets.sh and db-init helpers. Maps a relay/feed source to its synthetic database. Single source of truth so the two cannot drift.
db_for_service() {
  case "$1" in
    analytics-core) echo analytics_synthetic_test ;;
    audit-core) echo audit_synthetic_test ;;
    cell-lifecycle-core) echo fleet_synthetic_test ;;
    clinical-content-core) echo content_synthetic_test ;;
    hr-payroll-core) echo hr_synthetic_test ;;
    integration-management-core) echo integration_synthetic_test ;;
    nutrition-core) echo nutrition_synthetic_test ;;
    offline-sync-core) echo offline_synthetic_test ;;
    programmes-core) echo programmes_synthetic_test ;;
    operations-core) echo operations_synthetic_test ;;
    pharmacy-core) echo pharmacy_synthetic_test ;;
    portal-core) echo portal_synthetic_test ;;
    privacy-core) echo privacy_synthetic_test ;;
    referrals-core) echo referrals_synthetic_test ;;
    reliability-core) echo reliability_synthetic_test ;;
    scheduling-core) echo scheduling_synthetic_test ;;
    clinical-core) echo clinical_synthetic_test ;;
    insurance-core) echo insurance_synthetic_test ;;
    specialty-core) echo specialty_synthetic_test ;;
    staff-signin) echo signin_synthetic_test ;;
    identity) echo identity_synthetic_test ;;
    *) echo "unknown service $1" >&2; return 1 ;;
  esac
}
db_for_schema() {
  case "$1" in
    medicuria_fleet) echo fleet_synthetic_test ;;
    medicuria_content) echo content_synthetic_test ;;
    medicuria_hr) echo hr_synthetic_test ;;
    medicuria_insurance) db_for_service insurance-core ;;
    medicuria_specialty) db_for_service specialty-core ;;
    medicuria_integration) echo integration_synthetic_test ;;
    medicuria_nutrition) echo nutrition_synthetic_test ;;
    medicuria_offline) echo offline_synthetic_test ;;
    medicuria_programmes) echo programmes_synthetic_test ;;
    medicuria_operations) echo operations_synthetic_test ;;
    medicuria_portal) echo portal_synthetic_test ;;
    medicuria_privacy) echo privacy_synthetic_test ;;
    medicuria_referral) echo referrals_synthetic_test ;;
    medicuria_reliability) echo reliability_synthetic_test ;;
    medicuria_schedule) echo scheduling_synthetic_test ;;
    *) echo "unknown schema $1" >&2; return 1 ;;
  esac
}
# The sources of the audit relay as "key|service", one per line, from its registry (services/audit-relay/config/sources.json).
audit_sources() {
  sed -n 's/.*"key": *"\([^"]*\)".*"service": *"\([^"]*\)".*/\1|\2/p' "$1"
}
# Staff sign-in and the identity database are made by their own one-shots after the service databases. db-init and secrets.sh leave them to audit-links.sh.
made_later() {
  case "$1" in staff-signin|identity|signin_synthetic_test|identity_synthetic_test) return 0 ;; *) return 1 ;; esac
}
# One source of relay.json: key, database.
audit_source_json() {
  printf '{"key":"%s","jdbcUrl":"jdbc:postgresql://postgres:5432/%s?logServerErrorDetail=false","username":"medicuria_audit_relay_reader","passwordFile":"/run/medicuria/reader_password"}' "$1" "$2"
}
