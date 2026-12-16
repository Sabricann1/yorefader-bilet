import crypto from 'node:crypto';

function getSecret() {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    'yorefader-bilet-fallback-secret'
  );
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sign(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verify(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (data.exp && Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function requireAdmin(req) {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const data = verify(token);
  if (!data || data.role !== 'admin') return null;
  return data;
}

// Returns the list of valid {username, password} admin accounts.
// Preferred: ADMIN_ACCOUNTS env var, a JSON array like
//   [{"username":"yorefader","password":"..."},{"username":"ahmet","password":"..."}]
// Falls back to the single ADMIN_USERNAME / ADMIN_PASSWORD pair so existing
// setups keep working without any change.
function getAdminAccounts() {
  const raw = process.env.ADMIN_ACCOUNTS;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const accounts = parsed
          .filter((a) => a && a.username && a.password)
          .map((a) => ({ username: String(a.username), password: String(a.password) }));
        if (accounts.length) return accounts;
      }
    } catch {
      // fall through to single-account fallback below
    }
  }
  const user = process.env.ADMIN_USERNAME;
  const pass = process.env.ADMIN_PASSWORD;
  if (user && pass) return [{ username: user, password: pass }];
  return [];
}

function findAdminAccount(username, password) {
  const accounts = getAdminAccounts();
  for (const acc of accounts) {
    const userOk = username.length > 0 && safeEqual(username, acc.username);
    const passOk = password.length > 0 && safeEqual(password, acc.password);
    if (userOk && passOk) return acc;
  }
  return null;
}

export { sign, verify, requireAdmin, safeEqual, getAdminAccounts, findAdminAccount };
