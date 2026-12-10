import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { getCloudStatus } from './services/cloudAdapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnv = path.resolve(__dirname, '../../.env');
const backendEnv = path.resolve(__dirname, '../.env');

if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
} else if (fs.existsSync(backendEnv)) {
  dotenv.config({ path: backendEnv });
}

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.DB_PATH
  ? path.resolve(__dirname, '../..', process.env.DB_PATH)
  : path.resolve(__dirname, '../data/wms.db');

const { app, db } = createApp({ dbPath: DB_PATH, autoSeedIfEmpty: true });

const server = app.listen(PORT, '127.0.0.1', () => {
  const cloud = getCloudStatus();
  console.log('==============================================================');
  console.log(`Cross-Border WMS Backend running at http://127.0.0.1:${PORT}`);
  console.log(`SQLite DB : ${DB_PATH}`);
  console.log(`Cloud Mode: ${cloud.modeLabel}`);
  console.log('==============================================================');
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
