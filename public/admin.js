(function () {
  window.WinterScene.startSnowfall(document.getElementById('snow-canvas'));

  const loginSection = document.getElementById('login-section');
  const dashboardSection = document.getElementById('dashboard-section');
  const logoutBtn = document.getElementById('logout-btn');
  const defaultPwWarning = document.getElementById('default-pw-warning');
  const globalToast = document.getElementById('global-toast');

  const loginForm = document.getElementById('login-form');
  const adminPasswordInput = document.getElementById('admin-password');
  const loginError = document.getElementById('login-error');

  const householdForm = document.getElementById('household-form');
  const householdNameInput = document.getElementById('household-name');
  const householdList = document.getElementById('household-list');

  const settingsForm = document.getElementById('settings-form');
  const settingTitle = document.getElementById('setting-title');
  const settingSubtitle = document.getElementById('setting-subtitle');
  const settingBudget = document.getElementById('setting-budget');

  const participantForm = document.getElementById('participant-form');
  const participantNameInput = document.getElementById('participant-name');
  const participantHouseholdSelect = document.getElementById('participant-household');
  const participantCountEl = document.getElementById('participant-count');
  const participantsTbody = document.getElementById('participants-tbody');
  const participantsEmpty = document.getElementById('participants-empty');

  const drawStatusText = document.getElementById('draw-status-text');
  const feasibilityText = document.getElementById('feasibility-text');
  const runDrawBtn = document.getElementById('run-draw-btn');
  const clearDrawBtn = document.getElementById('clear-draw-btn');

  const passwordsPanel = document.getElementById('passwords-panel');
  const passwordsTbody = document.getElementById('passwords-tbody');
  const copyAllBtn = document.getElementById('copy-all-btn');
  const toggleSpoilersBtn = document.getElementById('toggle-spoilers-btn');
  const spoilerColHeader = document.getElementById('spoiler-col-header');

  let state = null;
  let showSpoilers = false;
  let toastTimer = null;

  function showToast(msg, isError = false) {
    if (toastTimer) clearTimeout(toastTimer);
    globalToast.textContent = msg;
    globalToast.className = `feedback-msg ${isError ? 'error' : 'success'}`;
    globalToast.classList.remove('hidden');
    toastTimer = setTimeout(() => {
      globalToast.classList.add('hidden');
    }, 3600);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && url !== '/api/admin/login') {
      showLogin();
      throw new Error(data.error || 'Wymagane ponowne logowanie.');
    }
    if (!res.ok) {
      throw new Error(data.error || 'Wystąpił błąd.');
    }
    return data;
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label || 'Skopiowano do schowka.');
    } catch {
      window.prompt('Skopiuj ręcznie (Ctrl+C):', text);
    }
  }

  function showLogin() {
    dashboardSection.classList.add('hidden');
    logoutBtn.classList.add('hidden');
    loginSection.classList.remove('hidden');
    adminPasswordInput.focus();
  }

  async function loadDashboard() {
    const query = showSpoilers ? '?includePairs=1' : '';
    state = await api(`/api/admin/state${query}`);
    loginSection.classList.add('hidden');
    dashboardSection.classList.remove('hidden');
    logoutBtn.classList.remove('hidden');

    if (state.usingDefaultPassword) {
      defaultPwWarning.classList.remove('hidden');
    } else {
      defaultPwWarning.classList.add('hidden');
    }

    renderState();
  }

  function renderState() {
    if (!state) return;

    // Settings
    settingTitle.value = state.settings.title || '';
    settingSubtitle.value = state.settings.subtitle || '';
    settingBudget.value = state.settings.budgetNote || '';

    // Households list & dropdown
    householdList.textContent = '';
    const previousSelection = participantHouseholdSelect.value;
    participantHouseholdSelect.textContent = '';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = 'Bez przypisanego domu (może wylosować każdego)';
    participantHouseholdSelect.appendChild(defaultOpt);

    state.households.forEach((h) => {
      const opt = document.createElement('option');
      opt.value = h.id;
      opt.textContent = h.name;
      participantHouseholdSelect.appendChild(opt);

      const chip = document.createElement('span');
      chip.className = 'household-chip';

      const dot = document.createElement('span');
      dot.className = 'household-dot';
      dot.style.backgroundColor = h.color;

      const label = document.createElement('span');
      label.textContent = h.name;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'chip-remove';
      removeBtn.textContent = '×';
      removeBtn.title = `Usuń dom ${h.name}`;
      removeBtn.addEventListener('click', async () => {
        try {
          await api(`/api/admin/households/${encodeURIComponent(h.id)}`, { method: 'DELETE' });
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      });

      chip.appendChild(dot);
      chip.appendChild(label);
      chip.appendChild(removeBtn);
      householdList.appendChild(chip);
    });

    if (state.households.some((h) => h.id === previousSelection)) {
      participantHouseholdSelect.value = previousSelection;
    }

    // Participants table
    const count = state.participants.length;
    participantCountEl.textContent = `${count} ${count === 1 ? 'osoba' : count >= 2 && count <= 4 ? 'osoby' : 'osób'}`;
    participantsTbody.textContent = '';
    participantsEmpty.classList.toggle('hidden', count >= 2);

    state.participants.forEach((p) => {
      const tr = document.createElement('tr');

      const tdName = document.createElement('td');
      tdName.style.fontWeight = '600';
      tdName.textContent = p.name;

      const tdHousehold = document.createElement('td');
      const select = document.createElement('select');
      select.className = 'admin-select';
      select.setAttribute('aria-label', `Dom dla ${p.name}`);

      const soloOpt = document.createElement('option');
      soloOpt.value = '';
      soloOpt.textContent = 'Bez domu (singiel)';
      select.appendChild(soloOpt);

      state.households.forEach((h) => {
        const opt = document.createElement('option');
        opt.value = h.id;
        opt.textContent = h.name;
        select.appendChild(opt);
      });
      select.value = p.householdId || '';

      select.addEventListener('change', async () => {
        try {
          await api(`/api/admin/participants/${encodeURIComponent(p.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ householdId: select.value || null }),
          });
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      });
      tdHousehold.appendChild(select);

      const tdActions = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-danger';
      delBtn.textContent = 'Usuń';
      delBtn.addEventListener('click', async () => {
        try {
          await api(`/api/admin/participants/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
          await loadDashboard();
        } catch (err) {
          showToast(err.message, true);
        }
      });
      tdActions.appendChild(delBtn);

      tr.appendChild(tdName);
      tr.appendChild(tdHousehold);
      tr.appendChild(tdActions);
      participantsTbody.appendChild(tr);
    });

    // Draw status & feasibility
    const hasDraw = Boolean(state.draw && state.draw.assignments && state.draw.assignments.length > 0);
    if (hasDraw) {
      const dateStr = new Date(state.draw.createdAt).toLocaleString('pl-PL');
      drawStatusText.textContent = `Losowanie jest aktywne (utworzono: ${dateStr})`;
      runDrawBtn.textContent = 'Wylosuj ponownie';
      clearDrawBtn.classList.remove('hidden');
    } else {
      drawStatusText.textContent = 'Losowanie nie zostało jeszcze przeprowadzone.';
      runDrawBtn.textContent = 'Zatwierdź i wylosuj';
      clearDrawBtn.classList.add('hidden');
    }

    if (state.feasibility && state.feasibility.ok) {
      feasibilityText.textContent = 'Układ domów i uczestników pozwala na poprawne losowanie.';
      feasibilityText.style.color = '#9be8c3';
      runDrawBtn.disabled = false;
    } else {
      feasibilityText.textContent = state.feasibility?.error || 'Dodaj więcej uczestników.';
      feasibilityText.style.color = '#ffc5c5';
      runDrawBtn.disabled = true;
    }

    // Passwords table
    passwordsPanel.classList.toggle('hidden', !hasDraw);
    spoilerColHeader.classList.toggle('hidden', !showSpoilers);
    toggleSpoilersBtn.textContent = showSpoilers ? 'Ukryj pary' : 'Pokaż pary (spoiler)';

    if (hasDraw) {
      passwordsTbody.textContent = '';
      state.draw.assignments.forEach((a) => {
        const tr = document.createElement('tr');

        const tdGiver = document.createElement('td');
        tdGiver.style.fontWeight = '600';
        tdGiver.textContent = a.giverName;

        const tdHouse = document.createElement('td');
        tdHouse.textContent = a.householdName || '—';

        const tdCode = document.createElement('td');
        const badge = document.createElement('span');
        badge.className = 'code-badge';
        badge.textContent = a.codePlain;
        tdCode.appendChild(badge);

        const tdStatus = document.createElement('td');
        const statusSpan = document.createElement('span');
        if (a.viewedAt) {
          statusSpan.className = 'status-badge viewed';
          statusSpan.textContent = `Otwarto (${new Date(a.viewedAt).toLocaleDateString('pl-PL')})`;
        } else {
          statusSpan.className = 'status-badge pending';
          statusSpan.textContent = 'Oczekuje';
        }
        tdStatus.appendChild(statusSpan);

        tr.appendChild(tdGiver);
        tr.appendChild(tdHouse);
        tr.appendChild(tdCode);
        tr.appendChild(tdStatus);

        if (showSpoilers) {
          const tdReceiver = document.createElement('td');
          tdReceiver.style.color = '#E8B86D';
          tdReceiver.style.fontWeight = '600';
          tdReceiver.textContent = a.receiverName || '';
          tr.appendChild(tdReceiver);
        }

        const tdShare = document.createElement('td');
        const shareWrap = document.createElement('div');
        shareWrap.className = 'actions-inline';

        const copyCodeBtn = document.createElement('button');
        copyCodeBtn.type = 'button';
        copyCodeBtn.className = 'btn-secondary';
        copyCodeBtn.textContent = 'Kopiuj hasło';
        copyCodeBtn.addEventListener('click', () =>
          copyText(a.codePlain, `Skopiowano hasło dla: ${a.giverName}`)
        );

        const copyMsgBtn = document.createElement('button');
        copyMsgBtn.type = 'button';
        copyMsgBtn.className = 'btn-secondary';
        copyMsgBtn.textContent = 'Kopiuj wiadomość';
        copyMsgBtn.addEventListener('click', () => {
          const url = `${window.location.origin}/?kod=${encodeURIComponent(a.codePlain)}`;
          const msg = `Cześć ${a.giverName}! Zapraszam do naszego świątecznego losowania prezentów. Wejdź tutaj: ${url} lub wpisz na stronie ${window.location.origin} swoje prywatne hasło: ${a.codePlain}`;
          copyText(msg, `Skopiowano gotową wiadomość dla: ${a.giverName}`);
        });

        shareWrap.appendChild(copyCodeBtn);
        shareWrap.appendChild(copyMsgBtn);
        tdShare.appendChild(shareWrap);
        tr.appendChild(tdShare);

        passwordsTbody.appendChild(tr);
      });
    }
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.classList.add('hidden');
    try {
      await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password: adminPasswordInput.value }),
      });
      adminPasswordInput.value = '';
      await loadDashboard();
    } catch (err) {
      loginError.textContent = err.message;
      loginError.classList.remove('hidden');
    }
  });

  logoutBtn.addEventListener('click', async () => {
    await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
    showSpoilers = false;
    showLogin();
  });

  householdForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = householdNameInput.value.trim();
    if (!name) return;
    try {
      await api('/api/admin/households', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      householdNameInput.value = '';
      await loadDashboard();
      showToast(`Dodano dom: ${name}`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          title: settingTitle.value,
          subtitle: settingSubtitle.value,
          budgetNote: settingBudget.value,
        }),
      });
      showToast('Zapisano ustawienia.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  participantForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = participantNameInput.value.trim();
    if (!name) return;
    try {
      await api('/api/admin/participants', {
        method: 'POST',
        body: JSON.stringify({
          name,
          householdId: participantHouseholdSelect.value || null,
        }),
      });
      participantNameInput.value = '';
      participantNameInput.focus();
      await loadDashboard();
      showToast(`Dodano uczestnika: ${name}`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  runDrawBtn.addEventListener('click', async () => {
    const hasDraw = Boolean(state?.draw?.assignments?.length);
    if (hasDraw) {
      const ok = window.confirm(
        'Poprzednie losowanie i stare hasła przestaną działać. Czy na pewno wylosować od nowa?'
      );
      if (!ok) return;
    }
    try {
      await api('/api/admin/draw', { method: 'POST' });
      await loadDashboard();
      showToast('Wylosowano prezenty i wygenerowano prywatne hasła!');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  clearDrawBtn.addEventListener('click', async () => {
    const ok = window.confirm('Czy na pewno usunąć obecne wyniki losowania i hasła?');
    if (!ok) return;
    try {
      await api('/api/admin/draw', { method: 'DELETE' });
      showSpoilers = false;
      await loadDashboard();
      showToast('Wyczyszczono losowanie.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  copyAllBtn.addEventListener('click', () => {
    if (!state?.draw?.assignments) return;
    const lines = state.draw.assignments.map((a) => {
      const house = a.householdName ? ` (${a.householdName})` : '';
      return `${a.giverName}${house}: ${a.codePlain}`;
    });
    const text = `Link: ${window.location.origin}\n\nPrywatne hasła:\n${lines.join('\n')}`;
    copyText(text, 'Skopiowano listę wszystkich haseł.');
  });

  toggleSpoilersBtn.addEventListener('click', async () => {
    if (!showSpoilers) {
      const ok = window.confirm(
        'Uwaga: zobaczysz kto komu kupuje prezent (również wynik dla Ciebie). Pokazać pary?'
      );
      if (!ok) return;
    }
    showSpoilers = !showSpoilers;
    await loadDashboard();
  });

  (async function init() {
    try {
      const session = await api('/api/admin/session');
      if (session.authenticated) {
        await loadDashboard();
      } else {
        showLogin();
      }
    } catch {
      showLogin();
    }
  })();
})();
