import jwt from 'jsonwebtoken';
import { unauthorized, forbidden } from '../utils/errors.js';
import { ROLE_LABELS } from '../utils/constants.js';

export function getJwtSecret() {
  return process.env.JWT_SECRET || 'cross-border-wms-dev-jwt-secret-change-in-env';
}

export function signToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      username: user.username,
      displayName: user.display_name,
      role: user.role
    },
    getJwtSecret(),
    { expiresIn: '12h' }
  );
}

export function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return next(unauthorized('未提供身份认证凭据，请先登录'));
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    req.user = {
      id: payload.userId,
      username: payload.username,
      displayName: payload.displayName,
      role: payload.role
    };
    return next();
  } catch {
    return next(unauthorized('登录态无效或已过期，请重新登录'));
  }
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(unauthorized('请先登录后操作'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      const allowedNames = allowedRoles.map((r) => ROLE_LABELS[r] || r).join(' / ');
      const currentName = ROLE_LABELS[req.user.role] || req.user.role;
      return next(
        forbidden(`越权操作被拦截：当前角色「${currentName}」无权访问该接口，仅允许「${allowedNames}」操作`)
      );
    }
    return next();
  };
}
