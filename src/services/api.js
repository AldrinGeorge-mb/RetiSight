import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'retisight_access_token';

const httpClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api',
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

export const api = {
  // Auth
  async login(credentials) {
    return httpClient.post('/auth/login', credentials);
  },

  async logout() {
    return httpClient.post('/auth/logout');
  },

  async getMe() {
    return httpClient.get('/auth/me');
  },

  // Patients
  async getPatients(query = {}) {
    return httpClient.get('/patients', { params: query });
  },

  async createPatient(payload) {
    return httpClient.post('/patients', payload);
  },

  async updatePatient(patientId, payload) {
    return httpClient.put(`/patients/${patientId}`, payload);
  },

  // Screenings
  async runScreening(payload) {
    return httpClient.post('/screenings', payload);
  },

  async getScreenings(filters = {}) {
    return httpClient.get('/screenings', { params: filters });
  },

  async getScreeningById(screeningId) {
    return httpClient.get(`/screenings/${screeningId}`);
  },

  async submitSpecialistReview(screeningId, payload) {
    return httpClient.post(`/screenings/${screeningId}/review`, payload);
  },

  async logReportDownload(screeningId, filename) {
    return httpClient.post(`/screenings/${screeningId}/report-audit`, { filename });
  },

  // Admin
  async getUsers() {
    return httpClient.get('/admin/users');
  },

  async createUser(payload) {
    return httpClient.post('/admin/users', payload);
  },

  async updateUser(userId, payload) {
    return httpClient.patch(`/admin/users/${userId}`, payload);
  },

  async getSettings() {
    return httpClient.get('/admin/settings');
  },

  async updateSettings(payload) {
    return httpClient.put('/admin/settings', payload);
  },

  async getAdminStats() {
    return httpClient.get('/admin/stats');
  },

  async getSystemHealth() {
    return httpClient.get('/admin/health');
  },

  async getAuditLogs(filters = {}) {
    return httpClient.get('/admin/audit-logs', { params: filters });
  },
};
