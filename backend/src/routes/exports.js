import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { ROLES } from '../utils/constants.js';
import { listOrders } from '../services/orderService.js';
import { buildOrdersExportCsv } from '../services/exportService.js';

export function createExportsRouter(db) {
  const router = Router();

  router.get('/orders', authenticate, requireRole(ROLES.SELLER, ROLES.OPERATOR), (req, res, next) => {
    try {
      const orders = listOrders(db, {
        onlyRisk: req.query.onlyRisk,
        warehouseCode: req.query.warehouseCode,
        status: req.query.status,
        keyword: req.query.keyword
      });
      const csv = buildOrdersExportCsv(orders);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="cross-border-orders-export.csv"'
      );
      return res.send(Buffer.from(csv, 'utf8'));
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
