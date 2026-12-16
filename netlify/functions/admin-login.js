import { sign, findAdminAccount, getAdminAccounts } from './_lib/auth.js';

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Geçersiz istek.' }, 400);
  }

  const username = String(body.username || '');
  const password = String(body.password || '');

  if (!getAdminAccounts().length) {
    return json(
      { error: 'Yönetici hesabı yapılandırılmamış. Netlify ortam değişkenlerini kontrol edin.' },
      500
    );
  }

  const account = findAdminAccount(username, password);
  if (!account) {
    return json({ error: 'Kullanıcı adı veya şifre hatalı.' }, 401);
  }

  const token = sign({
    role: 'admin',
    username: account.username,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });

  return json({ token }, 200);
};
