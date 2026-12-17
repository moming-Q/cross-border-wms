import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { toPlain } from '../db/database.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { badRequest, unauthorized } from '../utils/errors.js';
import { ROLE_LABELS } from '../utils/constants.js';
import { getCloudStatus } from '../services/cloudAdapter.js';

export function createAuthRouter(db) {
  const router = Router();

  router.post('/login', (req, res, next) => {
    try {
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');

      if (!username || !password) {
        throw badRequest('请输入用户名和密码');
      }
      if (username.length > 64 || password.length > 128) {
        throw badRequest('用户名或密码长度超出限制');
      }

      const user = toPlain(db.prepare('SELECT * FROM users WHERE username = ?').get(username));
      if (!user || !bcrypt.compareSync(password, user.password_hash)) {
        throw unauthorized('用户名或密码错误');
      }

      const token = signToken(user);
      return res.json({
        code: 0,
        message: '登录成功',
        requestId: req.requestId,
        data: {
          token,
          user: {
            id: user.id,
            username: user.username,
            displayName: user.display_name,
            role: user.role,
            roleLabel: ROLE_LABELS[user.role] || user.role
          },
          cloudStatus: getCloudStatus()
        }
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/me', authenticate, (req, res) => {
    return res.json({
      code: 0,
      message: 'ok',
      requestId: req.requestId,
      data: {
        user: {
          ...req.user,
          roleLabel: ROLE_LABELS[req.user.role] || req.user.role
        },
        cloudStatus: getCloudStatus()
      }
    });
  });

  return router;
}
