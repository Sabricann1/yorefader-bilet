(function () {
  const state = {
    name: '',
    phone: '',
    selectedSeats: new Set(),
    seatsData: null, // { rows, seatStatus, prices: { alt, ust } }
    seatFloorMap: new Map(), // seatId -> 'alt' | 'ust'
    reservation: null, // { code, requestId, iban, prices, totalPrice, seatCount }
  };

  const $ = (id) => document.getElementById(id);

  function showStep(n) {
    document.querySelectorAll('.step').forEach((el) => el.classList.remove('active'));
    $(`step-${n}`).classList.add('active');
    document.querySelectorAll('.step-dot').forEach((dot) => {
      const dn = parseInt(dot.dataset.step, 10);
      dot.classList.remove('active', 'done');
      if (dn === n) dot.classList.add('active');
      else if (dn < n) dot.classList.add('done');
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showError(elId, msg) {
    const el = $(elId);
    el.textContent = msg;
    el.classList.add('show');
  }

  function clearError(elId) {
    const el = $(elId);
    el.textContent = '';
    el.classList.remove('show');
  }

  function setBtnLoading(btn, loading, label) {
    btn.disabled = loading;
    btn.innerHTML = loading ? `<span class="spinner"></span>${label || 'Yükleniyor...'}` : label;
  }

  // ---------- Copy to clipboard (IBAN / account name) ----------
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        return true;
      } catch (e2) {
        return false;
      }
    }
  }

  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.copyTarget;
      const el = $(targetId);
      if (!el) return;
      const ok = await copyText(el.textContent.trim());
      if (!ok) return;
      btn.classList.add('copied');
      clearTimeout(btn._copyTimeout);
      btn._copyTimeout = setTimeout(() => btn.classList.remove('copied'), 1500);
    });
  });

  // ---------- STEP 1 ----------
  $('step1-continue').addEventListener('click', async () => {
    clearError('step1-error');
    const name = $('input-name').value.trim();
    const phone = $('input-phone').value.trim();

    if (name.length < 3) {
      showError('step1-error', 'Lütfen ad soyad girin (en az 3 karakter).');
      return;
    }
    const digits = phone.replace(/[^\d]/g, '');
    if (digits.length < 10) {
      showError('step1-error', 'Lütfen geçerli bir telefon numarası girin.');
      return;
    }

    state.name = name;
    state.phone = phone;

    const btn = $('step1-continue');
    setBtnLoading(btn, true, 'Devam Et');
    try {
      await loadSeats();
      showStep(2);
    } catch (e) {
      showError('step1-error', 'Koltuk planı yüklenemedi. Lütfen tekrar deneyin.');
    } finally {
      setBtnLoading(btn, false, 'Devam Et');
    }
  });

  // ---------- STEP 2: seat map ----------
  async function loadSeats() {
    const res = await fetch('/api/seats');
    if (!res.ok) throw new Error('seats fetch failed');
    const data = await res.json();
    state.seatsData = data;
    state.seatFloorMap = new Map();
    for (const row of data.rows) {
      for (const seat of row.seats) state.seatFloorMap.set(seat.id, row.floor);
    }
    renderSeatMap();
  }

  function renderSeatMap() {
    const container = $('seat-map-container');
    container.innerHTML = '';
    const { rows, seatStatus, prices } = state.seatsData;

    const altRows = rows.filter((r) => r.floor === 'alt');
    const ustRows = rows.filter((r) => r.floor === 'ust');

    function buildFloor(label, floorRows) {
      const wrapper = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'floor-label';
      title.textContent = label;
      wrapper.appendChild(title);

      const mapDiv = document.createElement('div');
      mapDiv.className = 'seat-map';

      floorRows.forEach((row) => {
        const rowDiv = document.createElement('div');
        rowDiv.className = 'seat-row';

        const letterSpan = document.createElement('span');
        letterSpan.className = 'row-letter';
        letterSpan.textContent = row.letter;
        rowDiv.appendChild(letterSpan);

        row.seats.forEach((seat) => {
          const btn = document.createElement('button');
          btn.className = 'seat';
          btn.dataset.seatId = seat.id;
          btn.title = seat.id;
          if (seat.aisleAfter) btn.classList.add('aisle-after');

          const statusEntry = seatStatus[seat.id];
          const isUnavailable = !!statusEntry; // pending or sold - both shown as taken to customer
          const isSelected = state.selectedSeats.has(seat.id);

          if (isUnavailable) {
            btn.classList.add('unavailable');
            btn.disabled = true;
          } else if (isSelected) {
            btn.classList.add('selected');
          }

          btn.addEventListener('click', () => toggleSeat(seat.id));
          rowDiv.appendChild(btn);
        });

        mapDiv.appendChild(rowDiv);
      });

      wrapper.appendChild(mapDiv);
      return wrapper;
    }

    container.appendChild(buildFloor(`Alt Kat (${prices.alt} TL)`, altRows));
    container.appendChild(buildFloor(`Üst Kat / Balkon (${prices.ust} TL)`, ustRows));

    updateSelectionSummary();
  }

  function toggleSeat(seatId) {
    if (state.selectedSeats.has(seatId)) {
      state.selectedSeats.delete(seatId);
    } else {
      state.selectedSeats.add(seatId);
    }
    renderSeatMap();
  }

  function updateSelectionSummary() {
    const count = state.selectedSeats.size;
    const prices = state.seatsData?.prices || { alt: 0, ust: 0 };
    let total = 0;
    state.selectedSeats.forEach((id) => {
      total += prices[state.seatFloorMap.get(id)] || 0;
    });
    $('selected-count').textContent = count;
    $('selected-total').textContent = `${total} TL`;
    $('step2-continue').disabled = count === 0;
  }

  $('step2-back').addEventListener('click', () => showStep(1));

  $('step2-continue').addEventListener('click', async () => {
    clearError('step2-error');
    if (state.selectedSeats.size === 0) return;

    const btn = $('step2-continue');
    setBtnLoading(btn, true, 'Devam Et');
    try {
      const res = await fetch('/api/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: state.name,
          phone: state.phone,
          seatIds: Array.from(state.selectedSeats),
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        showError('step2-error', data.error || 'Bir hata oluştu, lütfen tekrar deneyin.');
        if (res.status === 409) {
          // someone else grabbed a seat - refresh the map
          state.selectedSeats.clear();
          await loadSeats();
        }
        return;
      }

      state.reservation = data;
      fillPaymentScreen(data);
      showStep(3);
    } catch (e) {
      showError('step2-error', 'Bağlantı hatası. Lütfen tekrar deneyin.');
    } finally {
      setBtnLoading(btn, false, 'Devam Et');
    }
  });

  // ---------- STEP 3: payment ----------
  function fillPaymentScreen(data) {
    $('payment-code').textContent = data.code;
    $('warning-code').textContent = data.code;
    $('iban-account-name').textContent = data.iban.accountName;
    $('iban-bank-name').textContent = data.iban.bankName;
    $('iban-number').textContent = data.iban.ibanNumber;
    $('payment-seat-count').textContent = data.seatCount;
    $('payment-total').textContent = `${data.totalPrice} TL`;
  }

  $('step3-continue').addEventListener('click', async () => {
    const btn = $('step3-continue');
    setBtnLoading(btn, true, 'Ödemeyi Yaptım');
    try {
      if (state.reservation) {
        fetch('/api/confirm-paid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestId: state.reservation.requestId }),
        }).catch(() => {});
      }
    } finally {
      fillConfirmationScreen();
      showStep(4);
      setBtnLoading(btn, false, 'Ödemeyi Yaptım');
    }
  });

  // ---------- STEP 4: confirmation ----------
  function fillConfirmationScreen() {
    $('final-code').textContent = state.reservation?.code || '-';
    $('final-seats').textContent = Array.from(state.selectedSeats).sort().join(', ');
  }
})();
