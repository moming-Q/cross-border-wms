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
  (error) => {
    const resp = error.response;
    if (resp && resp.status === 401 && !error.config?.url?.includes('/auth/login')) {
      clearAuthSession();
      window.location.hash = '#/login';
    }
    const payload = resp?.data;
    const msg = payload?.message || error.message || '请求失败，请检查后端服务是否已启动';
    const reqId = payload?.requestId ? ` [追踪ID: ${payload.requestId}]` : '';
    ElMessage.error({ message: `${msg}${reqId}`, duration: 4500 });
    return Promise.reject(error);
  }
);

export async function downloadCsvWithAuth(url, filename) {
  const resp = await api.get(url, { responseType: 'blob' });
  const blob = new Blob([resp.data], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

export default api;
