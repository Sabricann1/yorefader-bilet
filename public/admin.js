(function () {
  const TOKEN_KEY = 'yfd_admin_token';
  const $ = (id) => document.getElementById(id);

  let pollTimer = null;

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setToken(t) {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }

  function showLogin(message) {
    $('login-section').style.display = 'block';
    $('dashboard-section').style.display = 'none';
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (message) {
      $('login-error').textContent = message;
      $('login-error').classList.add('show');
    }
  }

  function showDashboard() {
    $('login-section').style.display = 'none';
    $('dashboard-section').style.display = 'block';
  }

  // ---------- Login ----------
  $('login-btn').addEventListener('click', async () => {
    const username = $('login-username').value.trim();
    const password = $('login-password').value;
    $('login-error').classList.remove('show');

    if (!username || !password) {
      $('login-error').textContent = 'Kullanıcı adı ve şifre gerekli.';
      $('login-error').classList.add('show');
      return;
    }

    const btn = $('login-btn');
    btn.disabled = true;
    btn.textContent = 'Giriş yapılıyor...';
    try {
      const res = await fetch('/api/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        $('login-error').textContent = data.error || 'Giriş başarısız.';
        $('login-error').classList.add('show');
        return;
      }
      setToken(data.token);
      showDashboard();
      await loadDashboard();
      startPolling();
    } catch (e) {
      $('login-error').textContent = 'Bağlantı hatası.';
      $('login-error').classList.add('show');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Giriş Yap';
    }
  });

  $('logout-btn').addEventListener('click', () => {
    setToken(null);
    showLogin();
  });

  // ---------- Tabs ----------
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      $('tab-content-pending').style.display = tab === 'pending' ? 'block' : 'none';
      $('tab-content-history').style.display = tab === 'history' ? 'block' : 'none';
      $('tab-content-log').style.display = tab === 'log' ? 'block' : 'none';
      if (tab === 'log') loadAuditLog();
    });
  });

  // ---------- WhatsApp helper ----------
  function toWhatsappNumber(phoneDigits) {
    let d = String(phoneDigits || '').replace(/[^\d]/g, '');
    if (d.startsWith('90') && d.length === 12) return d;
    if (d.startsWith('0')) d = d.slice(1);
    if (!d.startsWith('90')) d = '90' + d;
    return d;
  }

  function formatPhoneDisplay(phoneDigits) {
    const d = String(phoneDigits || '');
    if (d.length === 11 && d.startsWith('0')) {
      return `${d.slice(0,4)} ${d.slice(4,7)} ${d.slice(7,9)} ${d.slice(9,11)}`;
    }
    if (d.length === 10) {
      return `0${d.slice(0,3)} ${d.slice(3,6)} ${d.slice(6,8)} ${d.slice(8,10)}`;
    }
    return d;
  }

  function timeAgo(iso) {
    if (!iso) return '';
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.round(diffMs / 60000);
    if (mins < 1) return 'az önce';
    if (mins < 60) return `${mins} dk önce`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} sa önce`;
    return `${Math.round(hours / 24)} gün önce`;
  }

  // ---------- Dashboard ----------
  async function apiGet(path) {
    const res = await fetch(path, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (res.status === 401) {
      setToken(null);
      showLogin('Oturum süresi doldu, lütfen tekrar giriş yapın.');
      throw new Error('unauthorized');
    }
    return res;
  }

  async function apiPost(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify(body),
    });
    if (res.status === 401) {
      setToken(null);
      showLogin('Oturum süresi doldu, lütfen tekrar giriş yapın.');
      throw new Error('unauthorized');
    }
    return res;
  }

  async function loadDashboard() {
    try {
      const res = await apiGet('/api/admin-requests');
      const data = await res.json();
      if (!res.ok) return;

      $('sum-total').textContent = data.summary.total;
      $('sum-sold').textContent = data.summary.sold;
      $('sum-pending').textContent = data.summary.pending;
      $('sum-available').textContent = data.summary.available;

      renderPending(data.pending);
      renderHistory(data.history);
    } catch (e) {
      // already handled (unauthorized) or network issue - ignore silently on poll
    }
  }

  function renderPending(list) {
    const container = $('pending-list');
    if (!list.length) {
      container.innerHTML = '<div class="empty-state">Bekleyen talep yok.</div>';
      return;
    }
    container.innerHTML = '';
    list.forEach((r) => {
      const wa = toWhatsappNumber(r.phone);
      const div = document.createElement('div');
      div.className = 'request-card';
      div.innerHTML = `
        <div class="request-top">
          <div>
            <div class="request-name">${escapeHtml(r.name)}</div>
            <div class="request-phone">${formatPhoneDisplay(r.phone)}</div>
          </div>
          <div class="request-code">${r.code}</div>
        </div>
        <div class="request-seats"><span class="seats-label">Koltuklar:</span> ${r.seats.join(', ')} (${r.seats.length} adet) · <strong>${r.totalPrice} TL</strong></div>
        <div class="request-meta">
          Talep: ${timeAgo(r.createdAt)}
          ${r.paymentClaimedAt ? `· <span class="paid-flag">Ödeme bildirdi: ${timeAgo(r.paymentClaimedAt)}</span>` : ''}
        </div>
        <div class="request-actions">
          <button class="btn-sm btn-approve" data-action="approve" data-id="${r.id}">Onayla</button>
          <button class="btn-sm btn-reject" data-action="reject" data-id="${r.id}">Reddet</button>
          <a class="btn-whatsapp" href="https://wa.me/${wa}" target="_blank" rel="noopener" title="WhatsApp'ta aç">💬</a>
        </div>
      `;
      container.appendChild(div);
    });

    container.querySelectorAll('button[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => decide(btn.dataset.id, btn.dataset.action, btn));
    });
  }

  function ticketLink(r) {
    return `${location.origin}/bilet.html?c=${encodeURIComponent(r.code)}&t=${encodeURIComponent(r.token)}`;
  }

  function buildTicketMessage(r) {
    const link = ticketLink(r);
    return (
      `Merhaba ${r.name}! 🎉 Yörefader Kültür - Sanat biletiniz onaylandı.\n\n` +
      `Koltuklar: ${r.seats.join(', ')} (${r.seats.length} adet)\n` +
      `Bilet kodu: ${r.code}\n\n` +
      `Biletinizi ve QR kodunuzu görüntülemek için:\n${link}\n\n` +
      `Gösteri günü kapıda görevliye bu QR kodu gösterin. İyi seyirler dileriz! 🎭`
    );
  }

  function renderHistory(list) {
    const container = $('history-list');
    if (!list.length) {
      container.innerHTML = '<div class="empty-state">Geçmiş kayıt yok.</div>';
      return;
    }
    container.innerHTML = '';
    list.forEach((r) => {
      const div = document.createElement('div');
      div.className = 'request-card';
      const isApproved = r.status === 'onaylandı';
      const wa = toWhatsappNumber(r.phone);
      const waText = isApproved
        ? encodeURIComponent(buildTicketMessage(r))
        : '';
      div.innerHTML = `
        <div class="request-top">
          <div>
            <div class="request-name">${escapeHtml(r.name)}</div>
            <div class="request-phone">${formatPhoneDisplay(r.phone)}</div>
          </div>
          <span class="status-badge ${r.status}">${r.status === 'onaylandı' ? 'Onaylandı' : 'Reddedildi'}</span>
        </div>
        <div class="request-seats"><span class="seats-label">Koltuklar:</span> ${r.seats.join(', ')} (${r.seats.length} adet) · <strong>${r.totalPrice} TL</strong> · Kod: ${r.code}</div>
        <div class="request-meta">${timeAgo(r.decidedAt || r.createdAt)}${r.usedAt ? ` · <span class="paid-flag">Kapıda kullanıldı: ${timeAgo(r.usedAt)}</span>` : ''}</div>
        <div class="request-actions">
          ${isApproved ? `<a class="btn-sm btn-whatsapp-wide" href="https://wa.me/${wa}?text=${waText}" target="_blank" rel="noopener">💬 Bilet Gönder</a>` : ''}
          <button class="btn-sm btn-reject" data-action="delete" data-id="${r.id}">Sil (koltukları boşalt)</button>
        </div>
      `;
      container.appendChild(div);
    });

    container.querySelectorAll('button[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!confirm('Bu kaydı silmek istediğinize emin misiniz? Koltuklar tekrar boşa çıkacak.')) return;
        decide(btn.dataset.id, btn.dataset.action, btn);
      });
    });
  }

  // ---------- Audit log ----------
  function logActionLabel(action) {
    switch (action) {
      case 'approve': return 'Onayladı';
      case 'reject': return 'Reddetti';
      case 'delete': return 'Sildi';
      case 'verify_valid': return 'Kapıda onayladı (QR)';
      default: return action;
    }
  }

  async function loadAuditLog() {
    const container = $('log-list');
    container.innerHTML = '<div class="empty-state">Yükleniyor...</div>';
    try {
      const res = await apiGet('/api/admin-audit-log');
      const data = await res.json();
      if (!res.ok) return;
      if (!data.entries.length) {
        container.innerHTML = '<div class="empty-state">Henüz kayıt yok.</div>';
        return;
      }
      container.innerHTML = '';
      data.entries.forEach((e) => {
        const div = document.createElement('div');
        div.className = 'log-card';
        div.innerHTML = `
          <div class="log-top">
            <span class="log-action ${e.action}">${logActionLabel(e.action)}</span>
            <span class="log-time">${timeAgo(e.ts)}</span>
          </div>
          <div class="log-by">Yönetici: ${escapeHtml(e.by)}</div>
          <div class="log-detail">${e.name ? escapeHtml(e.name) + ' · ' : ''}${e.seats ? e.seats.join(', ') + ' · ' : ''}${e.code ? 'Kod: ' + e.code : ''}</div>
        `;
        container.appendChild(div);
      });
    } catch (e) {
      // unauthorized already handled
    }
  }

  async function decide(requestId, action, btnEl) {
    const card = btnEl.closest('.request-card');
    card.querySelectorAll('button').forEach((b) => (b.disabled = true));
    try {
      const res = await apiPost('/api/admin-decide', { requestId, action });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'İşlem başarısız.');
      }
      await loadDashboard();
    } catch (e) {
      // unauthorized already handled
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(loadDashboard, 20000);
  }

  // ---------- Init ----------
  (async function init() {
    if (getToken()) {
      showDashboard();
      await loadDashboard();
      startPolling();
    } else {
      showLogin();
    }
  })();
})();
