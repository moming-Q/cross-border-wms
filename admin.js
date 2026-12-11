
import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { ROLES } from '../utils/constants.js';
import { resetAndSeed } from '../db/seed.js';

export function createAdminRouter(db) {
  const router = Router();

  // 数据库重置仅允许开发环境中的运营人员执行
  router.post(
    '/seed-reset',
    authenticate,
    requireRole(ROLES.OPERATOR),
    (req, res, next) => {
      try {
        if (process.env.NODE_ENV !== 'development') {
          return res.status(403).json({
            code: 403,
            message: '数据库重置功能仅允许在开发环境中使用',
            requestId: req.requestId
          });
        }

        const summary = resetAndSeed(db);

        return res.json({
          code: 0,
          message: '演示数据重置成功',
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
