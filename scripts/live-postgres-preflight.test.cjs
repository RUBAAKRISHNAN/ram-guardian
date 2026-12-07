const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  getParsedTarget,
  buildConnectionString,
  parseAndValidateConnectionUrl,
  parseAndValidateTarget,
} = require('./live-postgres-preflight.cjs');

const prefix = 'postgresql://ram_guardian_test_user:';
const suffix = '@localhost:5432/ram_guardian_test';

test('accepts a URL with a normal password', () => {
  const config = parseAndValidateTarget(`${prefix}simple-password${suffix}`);
  assert.deepEqual(getParsedTarget(config), {
    host: 'localhost',
    port: 5432,
    database: 'ram_guardian_test',
    username: 'ram_guardian_test_user',
  });
});

test('rejects empty input', () => {
  assert.throws(() => parseAndValidateTarget(''), /URL is missing/);
});

test('rejects password-only input with full-URL guidance', () => {
  assert.throws(() => parseAndValidateTarget('some-password'), /entire PostgreSQL connection URL/);
});

test('accepts an omitted port using PostgreSQL default port 5432', () => {
  const config = parseAndValidateTarget(
    'postgresql://ram_guardian_test_user:simple-password@localhost/ram_guardian_test',
  );
  assert.equal(config.host, 'localhost');
  assert.equal(Number(config.port), 5432);
  assert.equal(config.database, 'ram_guardian_test');
  assert.equal(config.user, 'ram_guardian_test_user');
});

test('accepts URL-encoded reserved password characters', () => {
  const config = parseAndValidateTarget(`${prefix}p%40ss%23%25%3Aword${suffix}`);
  assert.equal(config.password, 'p@ss#%:word');
});

test('builds a canonical URL and encodes reserved password characters', () => {
  const connectionUrl = buildConnectionString('p@ss#%:word');
  assert.equal(
    connectionUrl,
    'postgresql://ram_guardian_test_user:p%40ss%23%25%3Aword@localhost:5432/ram_guardian_test',
  );
  assert.deepEqual(getParsedTarget(parseAndValidateTarget(connectionUrl)), {
    host: 'localhost',
    port: 5432,
    database: 'ram_guardian_test',
    username: 'ram_guardian_test_user',
  });
});

for (const [label, url] of [
  ['wrong host', `postgresql://ram_guardian_test_user:password@base:5432/ram_guardian_test`],
  ['wrong port', `postgresql://ram_guardian_test_user:password@localhost:5433/ram_guardian_test`],
  ['wrong database', `postgresql://ram_guardian_test_user:password@localhost:5432/other_database`],
  ['wrong username', `postgresql://other_user:password@localhost:5432/ram_guardian_test`],
]) {
  test(`rejects ${label}`, () => {
    assert.throws(() => parseAndValidateTarget(url), /target mismatch/);
  });
}

test('rejects a malformed URL', () => {
  assert.throws(
    () => parseAndValidateTarget('postgresql://[::1/db'),
    /malformed/,
  );
});
