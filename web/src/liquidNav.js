/**
 * Liquid Pill Navbar ("Waterline" style adapted to Vanilla Vite JS)
 * - Smooth spring sliding active pill indicator with stretch-and-settle feel
 * - Crisp icon tap micro-animations (pop, drop, spin, wave)
 * - Keyboard Left/Right arrow navigation (RTL-aware)
 * - Respects prefers-reduced-motion
 */

export function setPillLabel(el, text) {
  if (!el) return;
  const lbl = el.querySelector('.pill-label');
  if (lbl) {
    lbl.textContent = text;
  } else {
    el.textContent = text;
  }
}

export function initLiquidPillNav(navId = 'liquid-pill-nav') {
  const nav = document.getElementById(navId);
  if (!nav) return { sync: () => {} };

  const indicator = nav.querySelector('.liquid-pill-indicator');
  const items = Array.from(nav.querySelectorAll('.pill-item'));
  if (!indicator || items.length === 0) return { sync: () => {} };

  const reducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let lastLeft = null;

  function getActiveItem() {
    return (
      nav.querySelector('.pill-item[aria-current="page"]') ||
      nav.querySelector('.pill-item.active') ||
      items[0]
    );
  }

  function moveIndicatorTo(target, animate = true) {
    if (!target) return;
    const navRect = nav.getBoundingClientRect();
    const itemRect = target.getBoundingClientRect();
    if (itemRect.width === 0) return;

    const left = itemRect.left - navRect.left;
    const width = itemRect.width;

    if (!animate || reducedMotion() || lastLeft === null) {
      indicator.style.transition = 'none';
      indicator.style.transform = `translate3d(${left}px, 0, 0)`;
      indicator.style.width = `${width}px`;
      indicator.style.opacity = '1';
      // Force reflow so subsequent transitions animate cleanly
      void indicator.offsetWidth;
      indicator.style.transition = '';
    } else {
      // Subtle liquid stretch during glide
      const dist = Math.abs(left - lastLeft);
      if (dist > 6) {
        indicator.classList.add('is-gliding');
        clearTimeout(indicator._glideTimer);
        indicator._glideTimer = setTimeout(() => {
          indicator.classList.remove('is-gliding');
        }, 260);
      }
      indicator.style.transform = `translate3d(${left}px, 0, 0)`;
      indicator.style.width = `${width}px`;
      indicator.style.opacity = '1';
    }
    lastLeft = left;
  }

  function triggerIconAnim(item) {
    if (reducedMotion()) return;
    const anim = item.getAttribute('data-anim');
    const icon = item.querySelector('.pill-icon');
    if (!anim || !icon) return;
    const cls = `anim-${anim}`;
    icon.classList.remove(cls);
    void icon.offsetWidth;
    icon.classList.add(cls);
    clearTimeout(icon._animTimer);
    icon._animTimer = setTimeout(() => icon.classList.remove(cls), 420);
  }

  items.forEach((item) => {
    item.addEventListener('pointerenter', () => {
      if (window.matchMedia('(hover: hover)').matches) {
        moveIndicatorTo(item, true);
      }
    });
    item.addEventListener('focus', () => {
      moveIndicatorTo(item, true);
    });
    item.addEventListener('click', () => {
      triggerIconAnim(item);
      moveIndicatorTo(item, true);
      // Settle back to the current page item if this was a toggle button
      if (item.tagName === 'BUTTON') {
        setTimeout(() => moveIndicatorTo(getActiveItem(), true), 260);
      }
    });
  });

  nav.addEventListener('pointerleave', () => {
    moveIndicatorTo(getActiveItem(), true);
  });

  // Keyboard Left / Right navigation (RTL-aware)
  nav.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const focusedIdx = items.indexOf(document.activeElement);
    if (focusedIdx === -1) return;
    e.preventDefault();
    const isRtl = document.documentElement.getAttribute('dir') === 'rtl';
    const step =
      (e.key === 'ArrowRight' && !isRtl) || (e.key === 'ArrowLeft' && isRtl) ? 1 : -1;
    const nextIdx = (focusedIdx + step + items.length) % items.length;
    items[nextIdx].focus();
  });

  const sync = (animate = false) => {
    requestAnimationFrame(() => moveIndicatorTo(getActiveItem(), animate));
  };

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => sync(false));
    ro.observe(nav);
  }
  window.addEventListener('resize', () => sync(false));

  // Initial settle after fonts/layout
  sync(false);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => sync(false));
  }

  return { sync };
}
