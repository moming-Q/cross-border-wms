import { FREIGHT_RATE_PER_KG, VOLUMETRIC_DIVISOR } from '../utils/constants.js';
import { badRequest } from '../utils/errors.js';
import { round2 } from '../utils/money.js';

/**
 * 运费计算规则（REQ-F-004）：
 *   体积重 = 长 × 宽 × 高 (cm) ÷ 6000（单位 kg）
 *   计费重 = max(实重, 体积重)
 *   运费 = 计费重 × 20 元（保留 2 位小数）
 */
export function calculateFreight({ actualWeight, lengthCm, widthCm, heightCm }) {
  const aw = Number(actualWeight);
  const l = Number(lengthCm);
  const w = Number(widthCm);
  const h = Number(heightCm);

  if (![aw, l, w, h].every((n) => Number.isFinite(n) && n > 0)) {
    throw badRequest('实重与长、宽、高（厘米）均须为大于 0 的合法数字');
  }
  if (aw > 10000 || l > 1000 || w > 1000 || h > 1000) {
    throw badRequest('实重不得超过 10000kg，长、宽、高均不得超过 1000cm');
  }

  const volumetricWeight = (l * w * h) / VOLUMETRIC_DIVISOR;
  const chargeableWeight = Math.max(aw, volumetricWeight);
  const shippingFee = round2(chargeableWeight * FREIGHT_RATE_PER_KG);

  return {
    actualWeight: round2(aw),
    lengthCm: round2(l),
    widthCm: round2(w),
    heightCm: round2(h),
    volumetricWeight: round2(volumetricWeight),
    chargeableWeight: round2(chargeableWeight),
    shippingFee
  };
}
