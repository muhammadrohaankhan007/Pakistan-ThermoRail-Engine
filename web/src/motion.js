/**
 * Restrained High-Craft Motion Module for Pakistan-ThermoRail-Engine
 * - Magnetic pointer attraction on primary actions (pointer: fine only)
 * - Mechanical split-flap display flip for factual dataset readouts
 * - Progressive scroll text reveal for "What We Do" and "Why We Do It"
 * All animations respect prefers-reduced-motion: reduce.
 */

const FLAP_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ';

function prefersReducedMotion() {
  return Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Subtle magnetic attraction on primary CTA buttons (desktop fine pointers only).
 */
export function initMagneticButtons(root = document) {
  if (prefersReducedMotion()) return;
  if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    return;
  }

  const buttons = root.querySelectorAll('[data-magnetic]');
  buttons.forEach((btn) => {
    if (btn.dataset.magneticBound === '1') return;
    btn.dataset.magneticBound = '1';

    const maxShift = 5;
    btn.addEventListener('pointermove', (e) => {
      const rect = btn.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width - 0.5;
      const relY = (e.clientY - rect.top) / rect.height - 0.5;
      const tx = Math.max(-maxShift, Math.min(maxShift, relX * maxShift * 2));
      const ty = Math.max(-maxShift, Math.min(maxShift, relY * maxShift * 2));
      btn.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
    });

    btn.addEventListener('pointerleave', () => {
      btn.style.transform = 'translate3d(0, 0, 0)';
    });
  });
}

/**
 * Mechanical split-flap plate readout for cohesive factual dataset parameters
 * (e.g. "ERA5|1991–2020", "787|CELLS", "10,216|SEGMENTS", "7|DAYS").
 */
export function initSplitFlap(root = document) {
  const groups = Array.from(root.querySelectorAll('[data-flap-plates]'));
  if (!groups.length) return;

  const reduced = prefersReducedMotion();

  function renderPlates(el, parts) {
    el.innerHTML = '';
    parts.forEach((part, idx) => {
      const plate = document.createElement('span');
      plate.className = idx === 0 ? 'flap-plate' : 'flap-plate flap-plate-muted';
      plate.textContent = part;
      el.appendChild(plate);
    });
  }

  function animateGroup(el, groupIdx) {
    if (el.dataset.flapDone === '1') return;
    el.dataset.flapDone = '1';
    if (reduced) return;

    const plates = Array.from(el.querySelectorAll('.flap-plate'));
    plates.forEach((plate, pIdx) => {
      setTimeout(() => {
        plate.classList.remove('is-flipping');
        void plate.offsetWidth;
        plate.classList.add('is-flipping');
      }, groupIdx * 90 + pIdx * 70);
    });
  }

  groups.forEach((el) => {
    const raw = el.getAttribute('data-flap-plates') || '';
    const parts = raw.split('|').filter(Boolean);
    if (parts.length) renderPlates(el, parts);
  });

  if (reduced || typeof IntersectionObserver === 'undefined') {
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const idx = groups.indexOf(entry.target);
          animateGroup(entry.target, Math.max(0, idx));
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.2 }
  );

  groups.forEach((el) => io.observe(el));
}

/**
 * Progressive scroll text reveal for editorial "What We Do" and "Why We Do It" blocks.
 */
export function initScrollTextReveal(root = document) {
  const blocks = Array.from(root.querySelectorAll('[data-scroll-reveal]'));
  if (!blocks.length) return;

  const reduced = prefersReducedMotion();

  if (reduced || typeof IntersectionObserver === 'undefined') {
    blocks.forEach((b) => b.classList.add('is-revealed'));
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15, rootMargin: '0px 0px -32px 0px' }
  );

  blocks.forEach((b) => {
    const rect = b.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      b.classList.add('is-revealed');
    } else {
      io.observe(b);
    }
  });
}

/**
 * Sync dual-layer text-roll buttons when labels change dynamically (e.g. EN <-> Urdu).
 */
export function setRollButtonLabel(btn, text) {
  if (!btn) return;
  const primary = btn.querySelector('.roll-text-primary');
  const clone = btn.querySelector('.roll-text-clone');
  if (primary && clone) {
    primary.textContent = text;
    clone.textContent = text;
  } else {
    btn.textContent = text;
  }
}

export function initEditorialMotion(root = document) {
  initMagneticButtons(root);
  initSplitFlap(root);
  initScrollTextReveal(root);
}
