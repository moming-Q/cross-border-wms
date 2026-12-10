import { reactive } from 'vue';

const STORAGE_KEY = 'cross_border_wms_session_v1';

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const saved = loadSaved();

export const authState = reactive({
  token: saved?.token || '',
  user: saved?.user || null,
  cloudStatus: saved?.cloudStatus || null
});

export function getAuthToken() {
  return authState.token;
}

export function setAuthSession({ token, user, cloudStatus }) {
  authState.token = token;
  authState.user = user;
  if (cloudStatus) authState.cloudStatus = cloudStatus;
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ token: authState.token, user: authState.user, cloudStatus: authState.cloudStatus })
  );
}

export function updateCloudStatus(cloudStatus) {
  authState.cloudStatus = cloudStatus;
  if (authState.token) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ token: authState.token, user: authState.user, cloudStatus: authState.cloudStatus })
    );
  }
}

export function clearAuthSession() {
  authState.token = '';
  authState.user = null;
  authState.cloudStatus = null;
  localStorage.removeItem(STORAGE_KEY);
}

export function getDefaultHomeByRole(role) {
  if (role === 'WAREHOUSE') return '/warehouse';
  if (role === 'OPERATOR') return '/operator';
  return '/seller';
}
