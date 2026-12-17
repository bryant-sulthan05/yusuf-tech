import axios from 'axios';
import { mockAdapter } from './mock';

export const isMock = import.meta.env.VITE_USE_MOCK === 'true';

// Semua request FE -> BE lewat instance Axios ini.
// Mock hanya digunakan jika VITE_USE_MOCK=true; default-nya request dikirim ke backend.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'https://cloud-api.yusufghazali.com',
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
  ...(isMock ? { adapter: mockAdapter } : {}),
});

export const chatbotApi = axios.create({
  baseURL: import.meta.env.VITE_CHATBOT_API_URL || import.meta.env.VITE_API_URL || 'https://cloud-api.yusufghazali.com',
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
  ...(isMock ? { adapter: mockAdapter } : {}),
});

export const paymentApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'https://cloud-api.yusufghazali.com',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

const CUSTOMER_TOKEN_KEY = 'yt_customer_token';
export const customerAuth = {
  get: () => localStorage.getItem(CUSTOMER_TOKEN_KEY),
  set: (token) => localStorage.setItem(CUSTOMER_TOKEN_KEY, token),
  clear: () => localStorage.removeItem(CUSTOMER_TOKEN_KEY),
};
paymentApi.interceptors.request.use((config) => {
  const token = customerAuth.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export const customerApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'https://cloud-api.yusufghazali.com',
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});
customerApi.interceptors.request.use((config) => {
  const token = customerAuth.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
  config.headers.Pragma = 'no-cache';
  return config;
});
customerApi.interceptors.response.use((response) => response, (error) => {
  const requestAuthorization = error?.config?.headers?.Authorization
    || error?.config?.headers?.get?.('Authorization');
  if (error?.response?.status === 401 && requestAuthorization === `Bearer ${customerAuth.get()}`) customerAuth.clear();
  return Promise.reject(error);
});

// ---------- Login ----------
const TOKEN_KEY = 'yt_token';
export const auth = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};
const attachToken = (config) => {
  const t = auth.get();
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
};
const handleAuthError = (e) => {
  if (e?.response?.status === 401 && !e.config?.url?.endsWith('/auth/login')) {
    auth.clear();
    if (window.location.pathname !== '/login') window.location.assign('/login');
  }
  return Promise.reject(e);
};

api.interceptors.request.use(attachToken);
api.interceptors.response.use((r) => r, handleAuthError);
chatbotApi.interceptors.request.use(attachToken);
chatbotApi.interceptors.response.use((r) => r, handleAuthError);

// Pesan error yang ramah untuk pengguna UMKM
export function errMsg(e) {
  const m = e?.response?.data?.message;
  if (m) return m;
  if (e?.code === 'ECONNABORTED') return 'Server terlalu lama merespons. Coba lagi beberapa saat lagi.';
  if (e?.code === 'ERR_NETWORK' || !e?.response) return 'Tidak dapat terhubung ke server. Periksa koneksi internetmu lalu coba lagi.';
  return 'Terjadi kesalahan di server. Coba lagi nanti.';
}
export const fieldErrors = (e) => e?.response?.data?.errors || {};
