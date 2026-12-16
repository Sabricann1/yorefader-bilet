import { sign, safeEqual } from './_lib/auth.js';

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

  const validUser = process.env.ADMIN_USERNAME;
  const validPass = process.env.ADMIN_PASSWORD;

  if (!validUser || !validPass) {
    return json(
      { error: 'Yönetici hesabı yapılandırılmamış. Netlify ortam değişkenlerini kontrol edin.' },
      500
    );
  }

  const userOk = username.length > 0 && safeEqual(username, validUser);
  const passOk = password.length > 0 && safeEqual(password, validPass);

  if (!userOk || !passOk) {
    return json({ error: 'Kullanıcı adı veya şifre hatalı.' }, 401);
  }

  const token = sign({ role: 'admin', username, exp: Date.now() + 12 * 60 * 60 * 1000 });

  return json({ token }, 200);
};
