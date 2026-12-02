# Authorized host provisioning

The playbook in `deploy/provisioning/site.yml` supports the Ubuntu Server 24.04 LTS x86-64 engineering candidate. It installs only explicitly pinned local `.deb` files, creates the locked Medicuria service identity, and prepares application directories. Hostname, SSH, time and kernel changes each have an additional opt-in. It does not format disks, change RAID, alter firmware, repartition storage or start a cluster.

## Prepare inputs

1. Reserve a disposable qualification environment or obtain the hospital change authorization for the exact hosts.
2. Build a release package with all transitive OS dependencies, exact versions, package identities, license notices, supplier signatures and a reviewed SBOM. Verify its release signature against the authorized trust root before supplying any package to the playbook.
3. Copy the approved packages to a root-controlled directory on each target, such as `/srv/medicuria-packages`. Preserve SSH host-key verification and use the approved privilege escalation mechanism.
4. Supply an explicit inventory with a `medicuria` host group. Do not use a wildcard fleet inventory. Keep credentials outside inventory and version control.
5. Supply a package manifest with `apiVersion` equal to `deployment.medicuria.io/packages/v1` and a nonempty `packages` array. Each entry has exactly `name`, `version`, `file`, and `sha256`. Digests contain real verified lowercase hexadecimal. Files are direct `.deb` children of the package directory. Versions are explicit pins. List packages in dependency order.

Run the byte-integrity verifier on the controller's copy of the bundle.

```sh
python3 deploy/provisioning/validate_local_packages.py /srv/medicuria-packages /secure/site/packages.json
```

Its `CONTENT_INTEGRITY_VERIFIED` result does not authenticate a release signer. The SEDM release verifier must independently approve the package signature and trust root.

## Review the playbook

Install the exact reviewed controller dependencies into an isolated control-node environment with a verified offline wheelhouse. The controller requirements file is a candidate pin requiring site security qualification. No installation command is run by this documentation.

Supply the following nonsensitive input values through an administrator-controlled variables file.

| Variable | Required purpose |
|---|---|
| `sedm_approval_reference` | Approved host change record for the exact reviewed plan |
| `sedm_signed_bundle_verified` | True only after SEDM signature verification succeeds |
| `sedm_package_directory` | Root-controlled local absolute directory |
| `sedm_packages` | Approved exact package manifest entries |
| `sedm_apply_host_changes` | False for inspection, explicit true for the separately authorized execution |
| `sedm_manage_hostname`, `sedm_hostname` | Optional approved hostname change |
| `sedm_manage_ssh` | Separate opt-in for the SSH baseline |
| `sedm_console_access_verified`, `sedm_authorized_key_login_verified`, `sedm_ssh_approval_reference` | Required before SSH configuration changes |
| `sedm_manage_time`, `sedm_ntp_servers` | Replace chrony configuration with approved hospital-local sources |
| `sedm_manage_kernel` | Optional approved IPv4 forwarding setting for the selected cluster |

```sh
ANSIBLE_CONFIG=deploy/provisioning/ansible.cfg ansible-playbook -i /secure/site/inventory.yml deploy/provisioning/site.yml --syntax-check
ANSIBLE_CONFIG=deploy/provisioning/ansible.cfg ansible-playbook -i /secure/site/inventory.yml deploy/provisioning/site.yml --check --diff -e @/secure/site/host-baseline.json
```

Review the diff and host identity before authorizing changes. Keep `--diff` output inside the hospital's secured operations records. The variables file must contain references and nonsensitive configuration, with credentials provided by the approved agent or escalation mechanism.

After explicit authorization, execute the same plan without `--check`, with `sedm_apply_host_changes` set to true. A plan or a boolean in an untrusted upload is not an approval authority. The execution agent must independently check the operator, target, operation approval and fingerprint.

## Retry and rollback

The playbook checks each installed package's exact version. It skips already completed package installations and applies idempotent account/directory configuration. `dpkg --install` never performs a network fetch. Missing dependencies stop execution, which can leave a package unpacked but unconfigured. Preserve the failed receipt, repair the approved dependency bundle, and rerun the same reviewed operation. Do not repair failures using an unrestricted package upgrade.

Managed configuration files use backups. SSH syntax validation runs before writing the drop-in and the complete configuration is validated before reload. Keep an independent console and the tested administrative connection available. If a baseline causes a problem, use the saved file backup through the separately approved recovery action and validate before reloading. Package downgrades, host restoration and storage changes need their own reviewed plan.

The playbook does not enable a firewall or change the current network policy automatically. The qualified cluster CNI and host firewall rule set must preserve SSH/console recovery, local DNS/time, database replication, backup and KMS/OIDC traffic. Review those rules against the actual site topology before authorizing enforcement. Absence of a qualified firewall plan remains a preflight blocker.

## Required environment verification

- Run on a clean disposable Ubuntu 24.04 VM, then rerun and verify there are no repeated changes.
- Tamper with one package and prove that all package checksum checks fail before the installation loop.
- Disconnect all internet routes and prove installation uses the complete local dependency bundle.
- Interrupt between packages, restart the host, resume and reconcile installed versions.
- Verify SSH key access, rejected root/password login, active time sources, target directory permissions and service identity restrictions.
- Record command, inventory digest, package manifest digest, baseline commit, result and independent reviewer.

No Linux VM provisioning evidence is implied by the presence of this playbook.
