const { mkdirSync, readFileSync, renameSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

function fileRoomStore(dataDir) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const read = id => {
    try {
      return JSON.parse(readFileSync(join(dataDir, `${id}.json`), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }
  };
  const write = room => {
    const file = join(dataDir, `${room.id}.json`);
    writeFileSync(`${file}.tmp`, JSON.stringify(room), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };
  return {
    read,
    create: write,
    update(id, change) {
      let next;
      const result = change(read(id), room => { next = room; });
      if (next) write(next);
      return result;
    },
    close: () => Promise.resolve(),
  };
}

function postgresRoomStore(connectionString) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000, allowExitOnIdle: true });
  pool.on('error', error => console.error('Idle room database connection failed:', error.message));

  async function transaction(change) {
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      const result = await change(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      client.release(discard);
    }
  }

  let initialized;
  function initialize() {
    if (!initialized) {
      initialized = transaction(async client => {
        await client.query('SELECT pg_advisory_xact_lock(2104387941)');
        await client.query('CREATE TABLE IF NOT EXISTS clocktower_rooms (id text PRIMARY KEY, state jsonb NOT NULL)');
      }).catch(error => {
        initialized = undefined;
        throw error;
      });
    }
    return initialized;
  }

  return {
    async read(id) {
      await initialize();
      const { rows } = await pool.query('SELECT state FROM clocktower_rooms WHERE id = $1', [id]);
      return rows[0]?.state ?? null;
    },
    async create(room) {
      await initialize();
      await pool.query('INSERT INTO clocktower_rooms (id, state) VALUES ($1, $2)', [room.id, room]);
    },
    async update(id, change) {
      await initialize();
      return transaction(async client => {
        const { rows } = await client.query('SELECT state FROM clocktower_rooms WHERE id = $1 FOR UPDATE', [id]);
        let next;
        const result = change(rows[0]?.state ?? null, room => { next = room; });
        if (next) await client.query('UPDATE clocktower_rooms SET state = $2 WHERE id = $1', [id, next]);
        return result;
      });
    },
    close: () => pool.end(),
  };
}

module.exports = { fileRoomStore, postgresRoomStore };
