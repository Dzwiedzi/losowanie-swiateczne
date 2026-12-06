(function () {
  const chime = new window.WinterScene.WinterChime();
  window.WinterScene.startSnowfall(document.getElementById('snow-canvas'));
  const tree = window.WinterScene.initInteractiveTree(
    document.getElementById('christmas-tree'),
    chime
  );

  const soundToggle = document.getElementById('sound-toggle');
  const soundLabel = document.getElementById('sound-label');
  soundToggle.addEventListener('click', () => {
    chime.enabled = !chime.enabled;
    soundToggle.setAttribute('aria-pressed', String(chime.enabled));
    soundLabel.textContent = chime.enabled ? 'Dźwięk: włączony' : 'Dźwięk: wyciszony';
    if (chime.enabled) {
      chime.playNote(659.25, 0.28, 0.04);
    }
  });

  const brandTitle = document.getElementById('brand-title');
  const eventTitle = document.getElementById('event-title');
  const eventSubtitle = document.getElementById('event-subtitle');
  const noDrawNotice = document.getElementById('no-draw-notice');

  const entryView = document.getElementById('entry-view');
  const revealView = document.getElementById('reveal-view');
  const revealForm = document.getElementById('reveal-form');
  const codeInput = document.getElementById('code-input');
  const revealSubmit = document.getElementById('reveal-submit');
  const revealError = document.getElementById('reveal-error');

  const revealGreeting = document.getElementById('reveal-greeting');
  const revealRecipient = document.getElementById('reveal-recipient');
  const revealNote = document.getElementById('reveal-note');
  const revealReset = document.getElementById('reveal-reset');

  function showError(msg) {
    revealError.textContent = msg;
    revealError.classList.remove('hidden');
  }

  function clearError() {
    revealError.textContent = '';
    revealError.classList.add('hidden');
  }

  async function loadPublicInfo() {
    try {
      const res = await fetch('/api/public');
      if (!res.ok) return;
      const data = await res.json();
      if (data.title) {
        document.title = data.title;
        brandTitle.textContent = data.title;
        eventTitle.textContent = data.title;
      }
      if (data.subtitle) {
        eventSubtitle.textContent = data.subtitle;
      }
      if (!data.hasDraw) {
        noDrawNotice.classList.remove('hidden');
      } else {
        noDrawNotice.classList.add('hidden');
      }
    } catch {
      // Keep default copy if offline/transient error
    }
  }

  function showRevealResult(data) {
    revealGreeting.textContent = `Cześć, ${data.giverName}!`;
    revealRecipient.textContent = data.receiverName;

    if (data.budgetNote) {
      revealNote.textContent = data.budgetNote;
      revealNote.classList.remove('hidden');
    } else {
      revealNote.classList.add('hidden');
    }

    entryView.classList.add('hidden');
    revealView.classList.remove('hidden');

    if (tree) {
      tree.celebrate();
    }
  }

  revealForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();

    const code = codeInput.value.trim();
    if (!code) {
      showError('Wpisz swoje prywatne hasło.');
      codeInput.focus();
      return;
    }

    revealSubmit.disabled = true;
    const prevText = revealSubmit.textContent;
    revealSubmit.textContent = 'Otwieranie koperty...';

    try {
      const res = await fetch('/api/reveal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();

      if (!res.ok) {
        showError(data.error || 'Nie udało się sprawdzić hasła.');
        return;
      }

      showRevealResult(data);
    } catch {
      showError('Brak połączenia z serwerem. Spróbuj ponownie za chwilę.');
    } finally {
      revealSubmit.disabled = false;
      revealSubmit.textContent = prevText;
    }
  });

  revealReset.addEventListener('click', () => {
    revealView.classList.add('hidden');
    entryView.classList.remove('hidden');
    codeInput.value = '';
    clearError();
    codeInput.focus();
  });

  // Pre-fill code if passed via ?kod=XXXX-XXXX (optional convenience)
  const params = new URLSearchParams(window.location.search);
  const prefill = params.get('kod');
  if (prefill) {
    codeInput.value = prefill;
  }

  loadPublicInfo();
})();
