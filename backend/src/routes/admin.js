import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { resetAndSeed } from '../db/seed.js';

export function createAdminRouter(db) {
  const router = Router();

  router.post('/seed-reset', authenticate, (req, res, next) => {
    try {
      const summary = resetAndSeed(db);
      return res.json({
        code: 0,
        message: '已成功重置全部初始化演示数据（含 CN/US 双仓、US 低库存商品与 24h 三买家同地址订单）',
        requestId: req.requestId,
        data: summary
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
