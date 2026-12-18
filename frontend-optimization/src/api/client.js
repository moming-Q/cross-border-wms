
import axios from 'axios';
import { ElMessage } from 'element-plus';
import { getAuthToken, clearAuthSession } from '../stores/auth.js';

const api = axios.create({
  baseURL: '/api',
  timeout: 15000
});

api.interceptors.request.use((config) => {
  const token = getAuthToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const resp = error.response;

    if (
      resp &&
      resp.status === 401 &&
      !error.config?.url?.includes('/auth/login')
    ) {
      clearAuthSession();
      window.location.hash = '#/login';
    }

    let payload = resp?.data;

    // 导出接口返回 Blob 错误时，尝试读取后端的 JSON 错误信息
    if (payload instanceof Blob) {
      try {
        const text = await payload.text();
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    const msg =
      payload?.message ||
      error.message ||
      '请求失败，请检查后端服务是否已启动';

    const reqId = payload?.requestId
      ? ` [追踪ID: ${payload.requestId}]`
      : '';

    ElMessage.error({
      message: `${msg}${reqId}`,
      duration: 4500
    });

    return Promise.reject(error);
  }
);

export async function downloadCsvWithAuth(url, filename) {
  const resp = await api.get(url, {
    responseType: 'blob'
  });

  const blob = new Blob([resp.data], {
    type: 'text/csv;charset=utf-8;'
  });

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  try {
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';

    document.body.appendChild(link);
    link.click();
  } finally {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }

    // 延迟释放，避免浏览器尚未开始下载就撤销临时 URL
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }
}

export default api;
