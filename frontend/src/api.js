import axios from 'axios';
import { clearSession } from './userSession';

const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use(cfg => {
  const token = localStorage.getItem('token');
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

// The server ended or refused this session: go back to the sign-in page
api.interceptors.response.use(r => r, err => {
  const url = err.config?.url || '';
  if (err.response?.status === 401 && !url.startsWith('/auth/') && localStorage.getItem('token')) {
    clearSession();
    sessionStorage.setItem('signOutReason', err.response.data?.error || 'Please sign in again.');
    window.location.assign('/login');
  }
  return Promise.reject(err);
});

export default api;
