import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

export function toPlain(row) {
  return row ? { ...row } : null;
}

export function toPlainList(rows) {
  return Array.isArray(rows) ? rows.map((r) => ({ ...r })) : [];
}

export function openDatabase(dbPath) {
  const resolved = dbPath || path.resolve(__dirname, '../../data/wms.db');
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolved !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
  }

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);
  return db;
}

export function withTransaction(db, fn) {
  let started = false;
  try {
    db.exec('BEGIN IMMEDIATE');
    started = true;
    const result = fn();
    db.exec('COMMIT');
    started = false;
    return result;
  } catch (err) {
    if (started) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore secondary rollback failure
      }
    }
    throw err;
  }
}
