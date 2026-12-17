import express from 'express';
import cors from 'cors';
import { openDatabase } from './db/database.js';
import { resetAndSeed } from './db/seed.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { errorHandler } from './middleware/errorHandler.js';
import { getCloudStatus } from './services/cloudAdapter.js';
import { createAuthRouter } from './routes/auth.js';
import { createInventoryRouter } from './routes/inventory.js';
import { createOrdersRouter } from './routes/orders.js';
import { createReplenishmentsRouter } from './routes/replenishments.js';
import { createExportsRouter } from './routes/exports.js';
import { createAdminRouter } from './routes/admin.js';
import { notFound } from './utils/errors.js';

export function createApp({ dbPath, autoSeedIfEmpty = true } = {}) {
  const db = openDatabase(dbPath);

  if (autoSeedIfEmpty) {
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
    if (!countRow || Number(countRow.cnt) === 0) {
      resetAndSeed(db);
    }
  }

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));
  app.use(requestIdMiddleware);

  app.get('/api/health', (req, res) => {
    res.json({
      code: 0,
      message: 'ok',
      requestId: req.requestId,
      data: {
        service: 'cross-border-wms-backend',
        cloudStatus: getCloudStatus()
      }
    });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api', createInventoryRouter(db));
  app.use('/api/orders', createOrdersRouter(db));
  app.use('/api/replenishments', createReplenishmentsRouter(db));
  app.use('/api/exports', createExportsRouter(db));
  app.use('/api/admin', createAdminRouter(db));

  app.use((req, _res, next) => {
    next(notFound(`接口路径不存在：${req.method} ${req.originalUrl}`));
  });

  app.use(errorHandler);

  return { app, db };
}
