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
        warehouseCode: req.query.warehouseCode
      });
      const csv = buildOrdersExportCsv(orders);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="cross-border-orders-export.csv"'
      );
      return res.send(csv);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
