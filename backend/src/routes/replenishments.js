import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { listReplenishments, triggerReplenishment } from '../services/replenishmentService.js';

export function createReplenishmentsRouter(db) {
  const router = Router();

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

  router.post('/trigger', authenticate, async (req, res, next) => {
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
  });

  return router;
}
