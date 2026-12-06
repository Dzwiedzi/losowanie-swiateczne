(function () {
  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  class WinterChime {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }

    ensureContext() {
      if (!this.enabled) return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playNote(freq = 659.25, duration = 0.35, gainLevel = 0.045, delay = 0) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainLevel, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    }

    playStarWave() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, idx) => this.playNote(n, 0.45, 0.04, idx * 0.07));
    }

    playRevealFanfare() {
      const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
      chord.forEach((n, idx) => this.playNote(n, 0.65, 0.045, idx * 0.08));
    }
  }

  function startSnowfall(canvas) {
    if (!canvas || prefersReducedMotion) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let flakes = [];

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.min(75, Math.max(28, Math.floor((width * height) / 22000)));
      if (flakes.length === 0) {
        flakes = Array.from({ length: targetCount }, () => createFlake(true));
      }
    }

    function createFlake(randomY) {
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -10,
        r: 1.1 + Math.random() * 2.4,
        vy: 0.35 + Math.random() * 0.75,
        vx: -0.25 + Math.random() * 0.5,
        alpha: 0.25 + Math.random() * 0.5,
        driftPhase: Math.random() * Math.PI * 2,
      };
    }

    function tick() {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.driftPhase += 0.012;
        f.x += f.vx + Math.sin(f.driftPhase) * 0.22;
        f.y += f.vy;

        if (f.y > height + 8 || f.x < -12 || f.x > width + 12) {
          flakes[i] = createFlake(false);
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(251, 246, 236, ${f.alpha})`;
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });
    requestAnimationFrame(tick);
  }

  function initInteractiveTree(svg, chime) {
    if (!svg) return null;

    const svgNS = 'http://www.w3.org/2000/svg';
    const sparkleLayer = svg.querySelector('#sparkle-layer');
    const ornaments = Array.from(svg.querySelectorAll('.ornament'));
    const star = svg.querySelector('.tree-star');
    const gifts = Array.from(svg.querySelectorAll('.gift-box'));
    const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 987.77];

    function spawnSparkles(cx, cy, count = 8, color = '#FFE39E') {
      if (!sparkleLayer || prefersReducedMotion) return;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const dist = 16 + Math.random() * 24;
        const tx = Math.cos(angle) * dist;
        const ty = Math.sin(angle) * dist;

        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', String(cx));
        dot.setAttribute('cy', String(cy));
        dot.setAttribute('r', String((1.8 + Math.random() * 1.8).toFixed(1)));
        dot.setAttribute('fill', color);
        dot.setAttribute('class', 'sparkle-particle');
        dot.style.setProperty('--tx', `${tx.toFixed(1)}px`);
        dot.style.setProperty('--ty', `${ty.toFixed(1)}px`);
        sparkleLayer.appendChild(dot);

        setTimeout(() => dot.remove(), 760);
      }
    }

    ornaments.forEach((el, idx) => {
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', `Bombka świąteczna ${idx + 1}`);

      const toggleOrnament = () => {
        el.classList.toggle('lit');
        const cx = Number(el.dataset.cx || 200);
        const cy = Number(el.dataset.cy || 200);
        spawnSparkles(cx, cy, 7, '#FFE6A7');
        chime.playNote(notes[idx % notes.length], 0.38, 0.045);
      };

      el.addEventListener('click', toggleOrnament);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleOrnament();
        }
      });
    });

    if (star) {
      star.setAttribute('tabindex', '0');
      star.setAttribute('role', 'button');
      star.setAttribute('aria-label', 'Gwiazda betlejemska na choince');

      const activateStar = () => {
        spawnSparkles(200, 38, 14, '#FFF2B8');
        chime.playStarWave();
        ornaments.forEach((el, i) => {
          setTimeout(() => {
            el.classList.add('lit');
          }, i * 45);
        });
      };

      star.addEventListener('click', activateStar);
      star.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activateStar();
        }
      });
    }

    gifts.forEach((gift, idx) => {
      gift.setAttribute('tabindex', '0');
      gift.setAttribute('role', 'button');
      gift.setAttribute('aria-label', `Prezent pod choinką ${idx + 1}`);

      const shakeGift = () => {
        gift.classList.remove('wiggle');
        void gift.offsetWidth;
        gift.classList.add('wiggle');
        const cx = Number(gift.dataset.cx || 200);
        const cy = Number(gift.dataset.cy || 410);
        spawnSparkles(cx, cy, 8, '#F6B8B8');
        chime.playNote(notes[(idx + 2) % notes.length], 0.3, 0.04);
      };

      gift.addEventListener('click', shakeGift);
      gift.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          shakeGift();
        }
      });
    });

    return {
      celebrate() {
        svg.classList.add('tree-celebrate');
        ornaments.forEach((el) => el.classList.add('lit'));
        spawnSparkles(200, 38, 16, '#FFF2B8');
        spawnSparkles(150, 220, 10, '#F7D288');
        spawnSparkles(250, 260, 10, '#F6B8B8');
        chime.playRevealFanfare();
        setTimeout(() => svg.classList.remove('tree-celebrate'), 2600);
      },
    };
  }

  window.WinterScene = {
    WinterChime,
    startSnowfall,
    initInteractiveTree,
  };
})();
