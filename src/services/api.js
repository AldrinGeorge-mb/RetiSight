import axios from 'axios';
import { mockBackend } from './mockBackend';

// Toggle to false and set VITE_API_BASE_URL to connect to live FastAPI HTTPS backend
export const USE_MOCK_API = true;
export const TOKEN_STORAGE_KEY = 'retisight_access_token';

const httpClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'https://api.retisight.local/v1',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

httpClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

function getToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export const api = {
  // Auth
  async login(credentials) {
    if (USE_MOCK_API) return mockBackend.login(credentials);
    return httpClient.post('/auth/login', credentials);
  },

  async logout() {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.logout(token);
    return httpClient.post('/auth/logout');
  },

  async getMe() {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getMe(token);
    return httpClient.get('/auth/me');
  },

  // Patients
  async getPatients(query = {}) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getPatients(token, query);
    return httpClient.get('/patients', { params: query });
  },

  async createPatient(payload) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.createPatient(token, payload);
    return httpClient.post('/patients', payload);
  },

  async updatePatient(patientId, payload) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.updatePatient(token, patientId, payload);
    return httpClient.put(`/patients/${patientId}`, payload);
  },

  // Screenings
  async runScreening(payload) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.validateAndRunScreening(token, payload);
    return httpClient.post('/screenings', payload);
  },

  async getScreenings(filters = {}) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getScreenings(token, filters);
    return httpClient.get('/screenings', { params: filters });
  },

  async getScreeningById(screeningId) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getScreeningById(token, screeningId);
    return httpClient.get(`/screenings/${screeningId}`);
  },

  async submitSpecialistReview(screeningId, payload) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.submitSpecialistReview(token, screeningId, payload);
    return httpClient.post(`/screenings/${screeningId}/review`, payload);
  },

  async logReportDownload(screeningId, filename) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.logReportDownload(token, screeningId, filename);
    return httpClient.post(`/screenings/${screeningId}/report-audit`, { filename });
  },

  // Admin
  async getUsers() {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getUsers(token);
    return httpClient.get('/admin/users');
  },

  async createUser(payload) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.createUser(token, payload);
    return httpClient.post('/admin/users', payload);
  },

  async updateUser(userId, payload) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.updateUser(token, userId, payload);
    return httpClient.patch(`/admin/users/${userId}`, payload);
  },

  async getSettings() {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getSettings(token);
    return httpClient.get('/admin/settings');
  },

  async updateSettings(payload) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.updateSettings(token, payload);
    return httpClient.put('/admin/settings', payload);
  },

  async getAdminStats() {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getAdminStats(token);
    return httpClient.get('/admin/stats');
  },

  async getSystemHealth() {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getSystemHealth(token);
    return httpClient.get('/admin/health');
  },

  async getAuditLogs(filters = {}) {
    const token = getToken();
    if (USE_MOCK_API) return mockBackend.getAuditLogs(token, filters);
    return httpClient.get('/admin/audit-logs', { params: filters });
  },

  resetDemoDatabase() {
    return mockBackend.resetDemoDatabase();
  },
};
