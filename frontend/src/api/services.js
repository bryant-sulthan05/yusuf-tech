import { api, chatbotApi, customerApi, paymentApi } from './client';

// Format respons yang disepakati: { status: 'success', data } atau { status: 'fail', message, errors? }
const get = (url, config) => api.get(url, config).then((r) => r.data.data);
const post = (url, body) => api.post(url, body).then((r) => r.data.data);
const put = (url, body) => api.put(url, body).then((r) => r.data.data);
const patch = (url, body) => api.patch(url, body).then((r) => r.data.data);
const chatGet = (url) => chatbotApi.get(url).then((r) => r.data.data);
const chatPost = (url, body) => chatbotApi.post(url, body).then((r) => r.data.data);
const paymentGet = (url, config) => paymentApi.get(url, config).then((r) => r.data.data);
const paymentPost = (url, body) => paymentApi.post(url, body).then((r) => r.data.data);
const customerGet = (url, config) => customerApi.get(url, config).then((r) => r.data.data);
const customerPost = (url, body) => customerApi.post(url, body).then((r) => r.data.data);
const customerPatch = (url, body) => customerApi.patch(url, body).then((r) => r.data.data);

const V1 = '/api/v1';

export const svc = {
  login: (email, password) => post(`${V1}/auth/login`, { email, password }),
  summary: () => get(`${V1}/dashboard/summary`),
  customers: () => get(`${V1}/customers`),
  createCustomer: (b) => post(`${V1}/customers`, b),
  updateCustomer: (id, b) => patch(`${V1}/customers/${encodeURIComponent(id)}`, b),
  sendCpanelCredentials: (id, credentials) => post(`${V1}/customers/${encodeURIComponent(id)}/send-cpanel-credentials`, credentials),
  packages: () => get(`${V1}/packages`),
  products: () => get(`${V1}/products`),
  createProduct: (b) => post(`${V1}/products`, b),
  updateProduct: (id, b) => put(`${V1}/products/${encodeURIComponent(id)}`, b),
  deleteProduct: (id) => api.delete(`${V1}/products/${encodeURIComponent(id)}`).then((r) => r.data.data),
  invoices: (status) => get(`${V1}/invoices`, { params: status && status !== 'all' ? { status } : {} }),
  createInvoice: (b) => post(`${V1}/invoices`, b),
  updateInvoice: (id, b) => patch(`${V1}/invoices/${encodeURIComponent(id)}`, b),
  payInvoice: (id) => patch(`${V1}/invoices/${id}/pay`),
  reminders: () => get(`${V1}/reminders`),
  sendReminder: (id) => post(`${V1}/reminders/${id}/send`),
  suspendLogs: () => get(`${V1}/suspend-logs`),
  settings: () => get(`${V1}/settings`),
  saveSettings: (b) => put(`${V1}/settings`, b),
  chatHistory: () => chatGet(`${V1}/chatbot/history`),
  chatFaqs: () => chatGet(`${V1}/chatbot/faqs`),
  createChatFaq: (faq) => chatPost(`${V1}/chatbot/faqs`, faq),
  sendChat: (message) => chatPost(`${V1}/chatbot/messages`, { message }),
  predictions: () => get(`${V1}/predictions`),
  paymentConfig: () => paymentGet(`${V1}/payments/config`),
  createPayment: (customer) => paymentPost(`${V1}/payments`, customer),
  paymentStatus: (orderId, checkoutSecret) => paymentGet(`${V1}/payments/${encodeURIComponent(orderId)}/status`, {
    headers: { 'X-Checkout-Secret': checkoutSecret },
  }),
  catalog: () => customerGet(`${V1}/catalog`),
  checkDomainAvailability: (domain) => customerGet(`${V1}/domain-availability`, { params: { domain } }),
  customerLogin: (email, password) => customerPost(`${V1}/customer/login`, { email, password }),
  requestCustomerPasswordReset: (email) => customerPost(`${V1}/customer/password-reset/request`, { email }),
  resetCustomerPassword: (email, code, password) => customerPost(`${V1}/customer/password-reset/verify`, { email, code, password }),
  requestCustomerActivation: (email) => customerPost(`${V1}/customer/activation/request`, { email }),
  activateCustomer: (email, code, password) => customerPost(`${V1}/customer/activation/verify`, { email, code, password }),
  customerAccount: () => customerGet(`${V1}/customer/account`, { params: { _fresh: Date.now() } }),
  updateCustomerProfile: (profile) => customerPatch(`${V1}/customer/account`, profile),
  resendCustomerFulfillmentEmail: () => customerPost(`${V1}/customer/fulfillment-email/resend`, {}),
};
