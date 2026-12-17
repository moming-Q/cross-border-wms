import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { getProductsWithInventory } from '../services/replenishmentService.js';
import { forbidden } from '../utils/errors.js';

export function createInventoryRouter(db) {
  const router = Router();

  router.get('/products', authenticate, (req, res, next) => {
    try {
      const items = getProductsWithInventory(db);
      return res.json({
        code: 0,
        message: 'ok',
        requestId: req.requestId,
        data: items
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/inventory', authenticate, (req, res, next) => {
    try {
      const items = getProductsWithInventory(db);
      return res.json({
        code: 0,
        message: 'ok',
        requestId: req.requestId,
        data: items
      });
    } catch (err) {
      return next(err);
    }
  });

  // 显式安全红线：禁止通过 API 直接修改商品、库存或税率配置（尤其防范卖家越权）
  router.all('/products', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：商品基础信息与安全库存为系统基线，严禁通过接口直接修改'));
  });

  router.all('/products/*', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：商品基础信息与安全库存为系统基线，严禁通过接口直接修改'));
  });

  router.all('/inventory', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：库存仅由下单事务与仓储流程受控变更，严禁手工直接修改库存'));
  });

  router.all('/inventory/*', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：库存仅由下单事务与仓储流程受控变更，严禁手工直接修改库存'));
  });

  router.all('/tax-rate', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：关税与增值税率由华为云函数统一锁定，严禁修改税率'));
  });

  router.all('/tax-rate/*', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：关税与增值税率由华为云函数统一锁定，严禁修改税率'));
  });

  return router;
}
