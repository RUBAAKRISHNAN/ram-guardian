const { parse } = require('pg-connection-string');
const { Pool } = require('pg');

const expectedTarget = {
  host: 'localhost',
  port: 5432,
  database: 'ram_guardian_test',
  user: 'ram_guardian_test_user',
};

function buildConnectionString(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('PostgreSQL test password is missing.');
  }
  const encodedPassword = encodeURIComponent(password);
  return `postgresql://${expectedTarget.user}:${encodedPassword}@${expectedTarget.host}:${expectedTarget.port}/${expectedTarget.database}`;
}

function parseAndValidateConnectionUrl(connectionUrl) {
  if (typeof connectionUrl !== 'string' || connectionUrl.length === 0) {
    throw new Error('PostgreSQL test connection URL is missing.');
  }

  if (!/^postgres(?:ql)?:\/\//i.test(connectionUrl)) {
    throw new Error('Enter the entire PostgreSQL connection URL, including its postgres:// or postgresql:// prefix.');
  }

  let config;
  try {
    config = parse(connectionUrl);
  } catch {
    throw new Error('PostgreSQL test connection URL is malformed.');
  }

  return config;
}

function getParsedTarget(config) {
  return {
    host: config.host || '',
    port: config.port === '' || config.port == null ? 5432 : Number(config.port),
    database: config.database || '',
    username: config.user || '',
  };
}

function validateTarget(config) {
  const parsedTarget = getParsedTarget(config);
  const mismatches = [];
  if (parsedTarget.host !== expectedTarget.host) mismatches.push('host');
  if (parsedTarget.port !== expectedTarget.port) mismatches.push('port');
  if (parsedTarget.database !== expectedTarget.database) mismatches.push('database');
  if (parsedTarget.username !== expectedTarget.user) mismatches.push('username');
  if (mismatches.length > 0) {
    throw new Error(`PostgreSQL connection target mismatch: ${mismatches.join(', ')}.`);
  }
  return parsedTarget;
}

function parseAndValidateTarget(connectionUrl) {
  const config = parseAndValidateConnectionUrl(connectionUrl);
  validateTarget(config);
  const effectivePort = config.port === '' || config.port == null ? 5432 : Number(config.port);
  return { ...config, port: String(effectivePort) };
}

async function verifyConnection(connectionUrl) {
  parseAndValidateTarget(connectionUrl);
  const pool = new Pool({
    connectionString: connectionUrl,
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    const result = await pool.query(
      'select current_database() as database_name, current_user as database_user, inet_server_port() as server_port',
    );
    const row = result.rows[0];
    if (
      row?.database_name !== expectedTarget.database ||
      row?.database_user !== expectedTarget.user ||
      Number(row?.server_port) !== expectedTarget.port
    ) {
      throw new Error('Connected PostgreSQL server did not match the disposable test database.');
    }
  } finally {
    await pool.end();
  }
}

module.exports = {
  buildConnectionString,
  getParsedTarget,
  parseAndValidateConnectionUrl,
  parseAndValidateTarget,
  verifyConnection,
};

if (require.main === module && process.argv.includes('--build-url')) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    input += chunk;
  });
  process.stdin.on('end', () => {
    try {
      const password = input.replace(/\r?\n$/, '');
      const connectionUrl = buildConnectionString(password);
      parseAndValidateTarget(connectionUrl);
      process.stdout.write(connectionUrl);
    } catch (error) {
      console.error(error instanceof Error ? error.message : 'PostgreSQL connection URL construction failed.');
      process.exitCode = 1;
    } finally {
      input = '';
    }
  });
} else if (require.main === module && process.argv.includes('--diagnose')) {
  try {
    const config = parseAndValidateConnectionUrl(process.env.RAM_GUARDIAN_TEST_DATABASE_URL);
    const target = getParsedTarget(config);
    const mismatches = [];
    if (target.host !== expectedTarget.host) mismatches.push('host');
    if (target.port !== expectedTarget.port) mismatches.push('port');
    if (target.database !== expectedTarget.database) mismatches.push('database');
    if (target.username !== expectedTarget.user) mismatches.push('username');
    console.log(JSON.stringify({
      host: target.host,
      port: target.port,
      database: target.database,
      username: target.username,
      mismatches,
    }));
    process.exitCode = mismatches.length === 0 ? 0 : 2;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'PostgreSQL URL parsing failed.');
    process.exitCode = 1;
  }
} else if (require.main === module) {
  verifyConnection(process.env.RAM_GUARDIAN_TEST_DATABASE_URL)
    .then(() => {
      console.log('PostgreSQL connection verified for the disposable test database.');
    })
    .catch((error) => {
      if (error?.message === 'PostgreSQL test connection URL is missing.') {
        console.error(error.message);
      } else if (error?.message === 'PostgreSQL test connection URL is malformed.') {
        console.error(error.message);
      } else if (error?.message.startsWith('PostgreSQL connection target mismatch:')) {
        console.error(error.message);
      } else if (error?.message === 'Connected PostgreSQL server did not match the disposable test database.') {
        console.error(error.message);
      } else {
        console.error('PostgreSQL connection verification failed' + (error?.code ? ` (${error.code})` : '.'));
      }
      process.exitCode = 1;
    });
}
