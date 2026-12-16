const { sign, safeEqual } = require('./_lib/auth');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Geçersiz istek.' }) };
  }

  const username = String(body.username || '');
  const password = String(body.password || '');

  const validUser = process.env.ADMIN_USERNAME;
  const validPass = process.env.ADMIN_PASSWORD;

  if (!validUser || !validPass) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Yönetici hesabı yapılandırılmamış. Netlify ortam değişkenlerini kontrol edin.' }),
    };
  }

  const userOk = username.length > 0 && safeEqual(username, validUser);
  const passOk = password.length > 0 && safeEqual(password, validPass);

  if (!userOk || !passOk) {
    return { statusCode: 401, body: JSON.stringify({ error: 'Kullanıcı adı veya şifre hatalı.' }) };
  }

  const token = sign({ role: 'admin', username, exp: Date.now() + 12 * 60 * 60 * 1000 });

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  };
};
