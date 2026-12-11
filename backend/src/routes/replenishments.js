import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { ROLES } from '../utils/constants.js';
import { listReplenishments, triggerReplenishment } from '../services/replenishmentService.js';

export function createReplenishmentsRouter(db) {
  const router = Router();

  // 所有已登录角色均可查看分仓补货建议
  router.get('/', authenticate, (req, res, next) => {
    try {
      const records = listReplenishments(db, { suggestDate: req.query.suggestDate });
      return res.json({
        code: 0,
        message: 'ok',
        requestId: req.requestId,
        data: records
      });
    } catch (err) {
      return next(err);
    }
  });

  // 仅允许运营人员（OPERATOR）手工触发云端补货函数，防止卖家/仓库越权触发
  router.post(
    '/trigger',
    authenticate,
    requireRole(ROLES.OPERATOR),
    async (req, res, next) => {
      try {
        const result = await triggerReplenishment(db, {
          triggerType: req.body?.triggerType || 'MANUAL',
          suggestDate: req.body?.suggestDate,
          requestId: req.requestId
        });
        return res.json({
          code: 0,
          message: result.idempotentHit
            ? `幂等保护生效：${result.suggestDate} 同商品同仓补货建议已存在，本次新增 0 条（跳过重复 ${result.skippedDuplicateCount} 条）`
            : `补货建议已由云端函数生成：本次新增 ${result.insertedCount} 条，跳过已存在 ${result.skippedDuplicateCount} 条`,
          requestId: req.requestId,
          data: result
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
