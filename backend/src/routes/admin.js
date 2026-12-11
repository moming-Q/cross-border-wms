import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { ROLES } from '../utils/constants.js';
import { forbidden } from '../utils/errors.js';
import { resetAndSeed } from '../db/seed.js';

export function createAdminRouter(db) {
  const router = Router();

  // 数据库重置仅允许开发环境（NODE_ENV === 'development'）下的运营人员（OPERATOR）执行
  router.post(
    '/seed-reset',
    authenticate,
    requireRole(ROLES.OPERATOR),
    (req, res, next) => {
      try {
        if ((process.env.NODE_ENV || 'development') !== 'development') {
          throw forbidden('越权操作被拦截：数据库重置功能仅允许在开发环境（NODE_ENV=development）中使用');
        }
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
    }
  );

  return router;
}
