// deploy/synthetic/init/renew-tls.sh against a small folder made the way init/secrets.sh makes it. Real keytool and openssl, no docker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(root, 'deploy/synthetic/init/renew-tls.sh').replaceAll('\\', '/');
const host = join(root, 'deploy/synthetic/renew-certificates.sh');
const has = (c) => spawnSync('bash', ['-c', `command -v ${c}`]).status === 0;
const sh = (cmd, cwd, env = {}) => spawnSync('bash', ['-c', cmd], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
// Git Bash turns "/CN=x" into a path; the doubled slash is its way out. Linux needs none.
const slash = process.platform === 'win32' ? '//' : '/';

const MAKE = `set -e
mkdir -p issuer tls-edge web db a-core old-app
printf secretpass1 > issuer/tls.pass; printf secretpass2 > tls-edge/tls.pass
keytool -genkeypair -alias ca -keyalg RSA -validity 5 -dname CN=OLD -ext bc:c -keystore ca.p12 -storetype PKCS12 -storepass capass1
keytool -exportcert -alias ca -keystore ca.p12 -storepass capass1 -rfc -file web/ca.pem
cp web/ca.pem tls-edge/ca.pem; echo another > old-app/ca.pem
for x in issuer:server:oidc.test tls-edge:edge:web.test,dns:api.test; do
  d=\${x%%:*}; r=\${x#*:}; a=\${r%%:*}; n=\${r#*:}; p=$(cat $d/tls.pass)
  keytool -genkeypair -alias $a -keyalg RSA -validity 5 -dname CN=\${n%%,*} -keystore $d/tls.p12 -storetype PKCS12 -storepass $p
  keytool -certreq -alias $a -keystore $d/tls.p12 -storepass $p -file r.csr
  keytool -gencert -alias ca -keystore ca.p12 -storepass capass1 -validity 5 -rfc -ext san=dns:$n -infile r.csr -outfile c.pem
  keytool -importcert -noprompt -alias ca -file web/ca.pem -keystore $d/tls.p12 -storepass $p
  keytool -importcert -noprompt -alias $a -file c.pem -keystore $d/tls.p12 -storepass $p
done
openssl req -new -newkey rsa:2048 -nodes -subj "$SLASH"CN=postgres -keyout db/server.key -out r.csr
keytool -gencert -alias ca -keystore ca.p12 -storepass capass1 -validity 5 -rfc -ext san=dns:postgres -infile r.csr -outfile db/server.crt
keytool -importcert -noprompt -alias ca -file web/ca.pem -keystore a-core/truststore.p12 -storetype PKCS12 -storepass trustpass1
echo "export JAVA_OPTS='-Xmx1m -Djavax.net.ssl.trustStorePassword=trustpass1'" > a-core/service.env
rm ca.p12 r.csr c.pem`;

test('both scripts are valid bash with LF endings and never delete the volume', () => {
  for (const p of [script, host]) {
    assert.equal(spawnSync('bash', ['-n', p]).status, 0);
    const s = readFileSync(p, 'utf8');
    assert.ok(!s.includes('\r'));
    assert.doesNotMatch(s, /down\s+-v|volume\s+rm/);
  }
});

test('the end dates are shown without a change; applying renews every copy, keeps names and passwords, and keeps the old files',
  { skip: !has('keytool') || !has('openssl') }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'mtls-'));
  try {
    const made = sh(MAKE, dir, { SLASH: slash });
    assert.equal(made.status, 0, made.stderr);
    const env = { MEDICURIA_TLS_ROOT: '.', MEDICURIA_TLS_SLASH: slash, MEDICURIA_SYNTHETIC_CERT_DAYS: '400' };
    const before = readFileSync(join(dir, 'web/ca.pem'), 'utf8');
    const check = sh(`sh "${script}" check`, dir, env);
    assert.equal(check.status, 0, check.stderr);
    assert.match(check.stdout, /web and service edge: .*GMT/);
    assert.equal(readFileSync(join(dir, 'web/ca.pem'), 'utf8'), before);

    const run = sh(`sh "${script}" apply`, dir, env);
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.match(run.stdout, /renewed: 7 files/);
    const ca = readFileSync(join(dir, 'web/ca.pem'), 'utf8');
    assert.notEqual(ca, before);
    assert.equal(readFileSync(join(dir, 'tls-edge/ca.pem'), 'utf8'), ca);
    assert.equal(readFileSync(join(dir, 'old-app/ca.pem'), 'utf8').trim(), 'another', 'a certificate of somebody else stays');
    // The edge still answers to both names, for more than a year, and the new authority vouches for it and for the database.
    const edge = sh(`keytool -exportcert -rfc -alias edge -keystore tls-edge/tls.p12 -storepass secretpass2 > e.pem
      openssl verify -CAfile web/ca.pem e.pem db/server.crt && openssl x509 -noout -ext subjectAltName -checkend 31536000 -in e.pem
      [ "$(openssl x509 -noout -pubkey -in db/server.crt)" = "$(openssl pkey -pubout -in db/server.key)" ] && echo KEY-MATCHES
      keytool -exportcert -rfc -alias ca -keystore a-core/truststore.p12 -storepass trustpass1 > t.pem; [ "$(openssl x509 -noout -fingerprint -in t.pem)" = "$(openssl x509 -noout -fingerprint -in web/ca.pem)" ] && echo TRUST-MATCHES`, dir);
    for (const want of [/e\.pem: OK/, /server\.crt: OK/, /DNS:web\.test, DNS:api\.test/, /will not expire/, /KEY-MATCHES/, /TRUST-MATCHES/]) assert.match(edge.stdout, want, edge.stderr);
    const kept = readdirSync(dir).find((f) => f.startsWith('.tls-before-'));
    assert.equal(readFileSync(join(dir, kept, 'web/ca.pem'), 'utf8'), before);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a trust store without a known password stops the renewal before anything is changed', { skip: !has('keytool') || !has('openssl') }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'mtls-'));
  try {
    assert.equal(sh(MAKE, dir, { SLASH: slash }).status, 0);
    writeFileSync(join(dir, 'a-core/service.env'), "export JAVA_OPTS='-Xmx1m'\n");
    const before = readFileSync(join(dir, 'web/ca.pem'), 'utf8');
    const run = sh(`sh "${script}" apply`, dir, { MEDICURIA_TLS_ROOT: '.', MEDICURIA_TLS_SLASH: slash });
    assert.notEqual(run.status, 0);
    assert.match(run.stderr, /nothing was changed/);
    assert.equal(readFileSync(join(dir, 'web/ca.pem'), 'utf8'), before);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
