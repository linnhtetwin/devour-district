// A small stand-in for Cloudflare D1 on Node's built-in SQLite, for local development and tests.
// It covers only what server/leaderboard.js uses: prepare/bind/first/all/run and batch.
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function createD1(file = ':memory:', migrationsDir = new URL('../migrations/', import.meta.url)) {
  const db = new DatabaseSync(file);
  // Like wrangler, each migration runs once; the applied ones are listed in d1_migrations.
  db.exec('CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY)');
  const applied = new Set(db.prepare('SELECT name FROM d1_migrations').all().map((row) => row.name));
  for (const name of readdirSync(migrationsDir).filter((entry) => entry.endsWith('.sql')).sort()) {
    if (applied.has(name)) continue;
    db.exec('BEGIN');
    db.exec(readFileSync(new URL(name, migrationsDir), 'utf8'));
    db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(name);
    db.exec('COMMIT');
  }
  const statement = (sql, params = []) => ({
    sql,
    params,
    bind: (...values) => statement(sql, values),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
  });
  return {
    prepare: (sql) => statement(sql),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(({ sql, params }) => ({ meta: { changes: Number(db.prepare(sql).run(...params).changes) } }));
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
