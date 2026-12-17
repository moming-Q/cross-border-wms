import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { ROLES } from '../utils/constants.js';
import { forbidden } from '../utils/errors.js';
import {
  createOrder,
  getOrderById,
  handleRiskOrder,
  listOrders,
  previewOrderRouting
} from '../services/orderService.js';
import { markCustomsAbnormal, weighAndAdvanceOrder } from '../services/logisticsService.js';
import { buildSingleOrderFeeCsv } from '../services/exportService.js';

export function createOrdersRouter(db) {
  const router = Router();

  router.get('/', authenticate, (req, res, next) => {
    try {
      const orders = listOrders(db, {
        onlyRisk: req.query.onlyRisk,
        warehouseCode: req.query.warehouseCode,
        status: req.query.status,
        keyword: req.query.keyword
      });
      return res.json({
        code: 0,
        message: 'ok',
        requestId: req.requestId,
        data: orders
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/preview', authenticate, requireRole(ROLES.SELLER), (req, res, next) => {
    try {
      const preview = previewOrderRouting(db, req.body || {});
      return res.json({
        code: 0,
        message: 'ok',
        requestId: req.requestId,
        data: preview
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', authenticate, requireRole(ROLES.SELLER), async (req, res, next) => {
    try {
      const order = await createOrder(db, req.user, req.body || {}, req.requestId);
      return res.status(201).json({
        code: 0,
        message: '发货单创建成功',
        requestId: req.requestId,
        data: order
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id', authenticate, (req, res, next) => {
    try {
      const order = getOrderById(db, req.params.id);
      return res.json({
        code: 0,
        message: 'ok',
        requestId: req.requestId,
        data: order
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id/fee-detail', authenticate, requireRole(ROLES.SELLER, ROLES.OPERATOR), (req, res, next) => {
    try {
      const order = getOrderById(db, req.params.id);
      if (req.query.format === 'csv') {
        const csv = buildSingleOrderFeeCsv(order);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="fee-detail-${order.order_no}.csv"`
        );
        return res.send(Buffer.from(csv, 'utf8'));
      }

      return res.json({
        code: 0,
        message: 'ok',
        requestId: req.requestId,
        data: {
          orderNo: order.order_no,
          sku: order.sku,
          productName: order.product_name,
          warehouseCode: order.warehouse_code,
          quantity: order.quantity,
          // 运费与税费严格分离返回，严禁合并
          freight: {
            actualWeightKg: order.actual_weight,
            volumetricWeightKg: order.volumetric_weight,
            chargeableWeightKg: order.chargeable_weight,
            shippingFee: order.shipping_fee,
            shippingFeeText: order.shipping_fee_text
          },
          tax: {
            declaredValue: order.declared_value,
            declaredValueText: order.declared_value_text,
            tariffFee: order.tariff_fee,
            tariffFeeText: order.tariff_fee_text,
            vatFee: order.vat_fee,
            vatFeeText: order.vat_fee_text,
            taxTotal: order.tax_total,
            taxTotalText: order.tax_total_text,
            taxSource: order.tax_source
          }
        }
      });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/:id/weigh-and-advance', authenticate, requireRole(ROLES.WAREHOUSE), (req, res, next) => {
    try {
      const updated = weighAndAdvanceOrder(db, req.user, req.params.id, req.body || {});
      return res.json({
        code: 0,
        message: '仓库操作成功',
        requestId: req.requestId,
        data: updated
      });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/:id/customs-abnormal', authenticate, requireRole(ROLES.WAREHOUSE), (req, res, next) => {
    try {
      const updated = markCustomsAbnormal(db, req.user, req.params.id, req.body || {});
      return res.json({
        code: 0,
        message: '清关异常状态已更新',
        requestId: req.requestId,
        data: updated
      });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/:id/risk-handle', authenticate, requireRole(ROLES.OPERATOR), (req, res, next) => {
    try {
      const updated = handleRiskOrder(db, req.user, req.params.id, req.body || {});
      return res.json({
        code: 0,
        message: '风险订单处置已记录',
        requestId: req.requestId,
        data: updated
      });
    } catch (err) {
      return next(err);
    }
  });

  // 显式安全红线：绝不允许直接覆盖修改、取消或删除订单（尤其是运营人员不得一键取消风险单）
  router.put('/:id', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：严禁直接修改订单主记录，请按角色使用对应受控业务接口'));
  });

  router.patch('/:id', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：严禁直接修改订单主记录，请按角色使用对应受控业务接口'));
  });

  router.all('/:id/cancel', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：系统严禁直接取消风险订单，运营人员仅可确认已查看或要求补充说明'));
  });

  router.delete('/:id', authenticate, (_req, _res, next) => {
    return next(forbidden('越权操作被拦截：系统严禁删除或直接取消已生成的订单'));
  });

  return router;
}
