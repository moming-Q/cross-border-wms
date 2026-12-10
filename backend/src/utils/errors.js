import { ERROR_CODES } from './constants.js';

export class AppError extends Error {
  constructor(statusCode, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message, details = null) {
  return new AppError(400, ERROR_CODES.VALIDATION, message, details);
}

export function unauthorized(message = '请先登录后再访问') {
  return new AppError(401, ERROR_CODES.UNAUTHORIZED, message);
}

export function forbidden(message = '当前角色无权执行此操作') {
  return new AppError(403, ERROR_CODES.FORBIDDEN, message);
}

export function notFound(message = '请求的资源不存在') {
  return new AppError(404, ERROR_CODES.NOT_FOUND, message);
}

export function conflict(message, details = null) {
  return new AppError(409, ERROR_CODES.CONFLICT, message, details);
}

export function cloudError(message, details = null) {
  return new AppError(502, ERROR_CODES.CLOUD_ERROR, message, details);
}
