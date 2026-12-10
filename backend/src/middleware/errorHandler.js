import { ERROR_CODES } from '../utils/constants.js';
import { AppError } from '../utils/errors.js';

export function errorHandler(err, req, res, _next) {
  const requestId = req.requestId || 'req-unknown';

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      code: err.code,
      message: err.message,
      requestId,
      data: err.details || null
    });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      code: ERROR_CODES.VALIDATION,
      message: '请求体 JSON 格式错误，请检查输入数据',
      requestId,
      data: null
    });
  }

  // 安全脱敏：绝不把原始堆栈或数据库 SQL 泄露到客户端
  if (process.env.SUPPRESS_HTTP_LOG !== '1') {
    console.error(`[${requestId}] Unhandled server error:`, err?.message || err);
  }

  return res.status(500).json({
    code: ERROR_CODES.INTERNAL,
    message: '服务器内部处理失败，请结合 requestId 查看服务端日志',
    requestId,
    data: null
  });
}
