// Cienka warstwa nad fetch – wszystkie wywołania backendu w jednym miejscu.

const TOKEN_KEY = 'fridgeSessionToken';
let sessionToken = window.localStorage.getItem(TOKEN_KEY);

export function setSessionToken(token) {
  sessionToken = token;
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearSessionToken() {
  sessionToken = null;
  window.localStorage.removeItem(TOKEN_KEY);
}

export function getSessionToken() {
  return sessionToken;
}

async function req(method, path, body) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
  const res = await fetch(`/api${path}`, {
    method,
    headers: Object.keys(headers).length ? headers : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Błąd ${res.status}`);
  return data;
}

export const api = {
  login: (email, password) => req('POST', '/auth/login', { email, password }),
  me: () => req('GET', '/auth/me'),
  logout: () => req('POST', '/auth/logout', { disablePush: false }),
  catalog: () => req('GET', '/catalog'),
  addCustomProduct: (name, cat) => req('POST', '/catalog/custom', { name, cat }),
  fridge: () => req('GET', '/fridge'),
  addItems: (items) => req('POST', '/fridge/items', { items }),
  setQty: (id, qty) => req('PATCH', `/fridge/items/${id}`, { qty }),
  remove: (id) => req('DELETE', `/fridge/items/${id}`),
  clearFridge: () => req('DELETE', '/fridge'),
  parseReceipt: (text) => req('POST', '/receipts/parse', { text }),
};
