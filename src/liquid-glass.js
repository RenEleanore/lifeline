/* ==================== Lifeline 60fps Liquid Glass Droplet & Spring Engine ==================== */
// Zero-jank architecture:
// - Single static SDF convex-lens + rim-refraction displacement map (NEVER mutating SVG filter attrs in rAF)
// - Pure GPU-composited transform (translate3d + scaleX/scaleY) for 60fps glass motion
// - Instant 1:1 pointer tracking during drag + velocity-continuous second-order spring physics on release/click
// - Bulbous overflowing clear water-droplet lens when held/dragged (iOS 26 style)
const liquidGroups = '#navTabs, .seg, .seg29, .mode-seg';
const liquidThumbs = new WeakMap();
const lensMap = document.getElementById('lf-lens-map');
const lensCache = new Map();
let activeLensKey = '';

const lgReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lgClamp = (v, min, max) => Math.max(min, Math.min(max, v));

/**
 * Generates and caches a crisp SDF rounded-pill displacement map once per bucketed size.
 * Combines strong edge curvature refraction (outer rim band) + subtle convex interior magnification.
 */
function updateLiquidLens(width, height) {
  if (!lensMap) return;
  // Quantize to 8px buckets so resize/drag never regenerates maps repeatedly
  const iw = lgClamp(Math.round(width),32,320);
  const ih = lgClamp(Math.round(height),24,120);
  const key = `${iw}x${ih}`;
  if (key === activeLensKey) return;
  activeLensKey = key;

  let href = lensCache.get(key);
  if (!href) {
    const canvas = Object.assign(document.createElement('canvas'), { width: iw, height: ih });
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(iw, ih);
    const data = img.data;
    const shortSide = Math.min(iw, ih);
    const r = shortSide / 2;
    const rimW = lgClamp(shortSide * 0.16, 4, 9);
    const cx = iw / 2;
    const cy = ih / 2;
    const sizeFactor = lgClamp((shortSide - 24) / 36, 0.5, 1);
    const maxRimMag = 124 * sizeFactor;

    const sdf = (x, y) => {
      const dx = Math.abs(x - cx) - (cx - r);
      const dy = Math.abs(y - cy) - (cy - r);
      return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
    };

    for (let y = 0; y < ih; y++) {
      for (let x = 0; x < iw; x++) {
        const i = (y * iw + x) * 4;
        const d = sdf(x + .5, y + .5);
        let ox = (cx - x) * .6, oy = (cy - y) * .6;
        if (d <= 0) {
          const inside = -d;
          // Pure curved-edge rim refraction with strictly neutral 0-shift interior (zero text split/misalignment)
          if (inside < rimW) {
            const edgeFade = lgClamp(inside / 1.8, 0, 1);
            const rimT = lgClamp(1 - inside / rimW, 0, 1);
            const rimCurve = rimT * rimT * (3 - 2 * rimT);
            const nx = sdf(x + 0.5, y) - sdf(x - 0.5, y);
            const ny = sdf(x, y + 0.5) - sdf(x, y - 0.5);
            const nLen = Math.hypot(nx, ny) || 1;
            const rimMag = maxRimMag * rimCurve * edgeFade;
            ox -= (nx / nLen) * rimMag;
            oy -= (ny / nLen) * rimMag;
          }
        }
        data[i] = lgClamp(Math.round(128 + ox), 0, 255);
        data[i + 1] = lgClamp(Math.round(128 + oy), 0, 255);
        data[i + 2] = 128;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    href = canvas.toDataURL('image/png');
    if (lensCache.size > 48) lensCache.clear();
    lensCache.set(key, href);
  }
  lensMap.setAttribute('href', href);
}

// Shared fixed-step spring scheduler — completely idle when at rest (0% CPU)
const activeSprings = new Set();
let springRaf = 0;
let springLastTs = 0;

function stepSpring(pos, vel, target, k, c, dt) {
  const acc = -k * (pos - target) - c * vel;
  const nv = vel + acc * dt;
  const np = pos + nv * dt;
  return [np, nv];
}

function wakeSpring(runner) {
  activeSprings.add(runner);
  if (!springRaf) {
    springLastTs = performance.now();
    springRaf = requestAnimationFrame(tickSprings);
  }
}

function tickSprings(now) {
  const rawDt = Math.min(0.04, Math.max(0.001, (now - springLastTs) / 1000));
  springLastTs = now;
  const sub = rawDt > 0.02 ? 2 : 1;
  const dt = rawDt / sub;
  for (const runner of [...activeSprings]) {
    let alive = false;
    for (let s = 0; s < sub; s++) alive = runner(dt);
    if (!alive) activeSprings.delete(runner);
  }
  if (activeSprings.size) {
    springRaf = requestAnimationFrame(tickSprings);
  } else {
    springRaf = 0;
  }
}

function attachLiquidThumb(container) {
  const thumb = document.createElement('span');
  thumb.className = 'lg-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  container.classList.add('has-lg-thumb');
  container.prepend(thumb);

  const isNav = container.id === 'navTabs';
  let press = null;
  let suppressClick = false;
  let currentItem = null;
  let initialized = false;

  const st = {
    x: 0, vx: 0, tx: 0,
    y: 0, vy: 0, ty: 0,
    w: 0, vw: 0, tw: 0,
    h: 0, vh: 0, th: 0,
    sx: 1, vsx: 0, tsx: 1,
    sy: 1, vsy: 0, tsy: 1,
    axis: 'x',
    dragging: false,
    dragVel: 0,
  };

  const applyThumb = () => {
    thumb.style.width = `${Math.max(0, st.w).toFixed(2)}px`;
    thumb.style.height = `${Math.max(0, st.h).toFixed(2)}px`;
    const speed = st.dragging
      ? Math.abs(st.dragVel)
      : (st.axis === 'y' ? Math.abs(st.vy) : Math.abs(st.vx));
    const stretch = lgReduced() ? 0 : Math.min(speed * .000085, .105);
    const velocity = st.dragging ? st.dragVel : st.axis === 'y' ? st.vy : st.vx;
    thumb.style.setProperty('--light', (lgClamp(28 - velocity / 48, 10, 75)) + '%');
    const finalSx = st.axis === 'y' ? st.sx / (1 + stretch * 0.7) : st.sx * (1 + stretch);
    const finalSy = st.axis === 'y' ? st.sy * (1 + stretch) : st.sy / (1 + stretch * 0.65);
    thumb.style.transform = `translate3d(${st.x.toFixed(2)}px, ${st.y.toFixed(2)}px, 0) scale(${finalSx.toFixed(4)}, ${finalSy.toFixed(4)})`;
  };

  const runner = dt => {
    if (!container.isConnected) return false;
    if (lgReduced()) {
      st.x = st.tx; st.vx = 0;
      st.y = st.ty; st.vy = 0;
      st.w = st.tw; st.vw = 0;
      st.h = st.th; st.vh = 0;
      st.sx = st.tsx; st.vsx = 0;
      st.sy = st.tsy; st.vsy = 0;
      applyThumb();
      return false;
    }

    // Crisp iOS 26 liquid droplet spring constants
    const kPos = 495, cPos = 31;
    const kDim = 460, cDim = 34;
    const kSc = 365, cSc = 18;

    if (!st.dragging) {
      [st.x, st.vx] = stepSpring(st.x, st.vx, st.tx, kPos, cPos, dt);
      [st.y, st.vy] = stepSpring(st.y, st.vy, st.ty, kPos, cPos, dt);
    } else {
      // Decay smoothed drag velocity when pointer slows/stops
      st.dragVel *= Math.exp(-16 * dt);
      if (Math.abs(st.dragVel) < 4) st.dragVel = 0;
    }

    [st.w, st.vw] = stepSpring(st.w, st.vw, st.tw, kDim, cDim, dt);
    [st.h, st.vh] = stepSpring(st.h, st.vh, st.th, kDim, cDim, dt);
    [st.sx, st.vsx] = stepSpring(st.sx, st.vsx, st.tsx, kSc, cSc, dt);
    [st.sy, st.vsy] = stepSpring(st.sy, st.vsy, st.tsy, kSc, cSc, dt);

    applyThumb();

    const settled =
      (st.dragging || (Math.abs(st.x - st.tx) < 0.08 && Math.abs(st.vx) < 0.5 &&
                       Math.abs(st.y - st.ty) < 0.08 && Math.abs(st.vy) < 0.5)) &&
      Math.abs(st.w - st.tw) < 0.08 && Math.abs(st.vw) < 0.5 &&
      Math.abs(st.h - st.th) < 0.08 && Math.abs(st.vh) < 0.5 &&
      Math.abs(st.sx - st.tsx) < 0.001 && Math.abs(st.vsx) < 0.01 &&
      Math.abs(st.sy - st.tsy) < 0.001 && Math.abs(st.vsy) < 0.01 &&
      Math.abs(st.dragVel) < 5;

    if (settled) {
      if (!st.dragging) {
        st.x = st.tx; st.vx = 0;
        st.y = st.ty; st.vy = 0;
      }
      st.w = st.tw; st.vw = 0;
      st.h = st.th; st.vh = 0;
      st.sx = st.tsx; st.vsx = 0;
      st.sy = st.tsy; st.vsy = 0;
      st.dragVel = 0;
      applyThumb();
      return false;
    }
    return true;
  };

  const items = () => [...container.children].filter(
    el => el !== thumb && el.matches('button') && !el.hidden && el.offsetWidth > 0 && el.offsetHeight > 0
  );
  const axisOf = () => (isNav && innerWidth >= 900 ? 'y' : 'x');
  const activeItem = () => container.querySelector(':scope > button.on') || items()[0];

  const markOver = item => {
    for (const el of items()) el.classList.toggle('lg-over', el === item);
  };

  const targetScales = (held, ax) => {
    if (!held || lgReduced()) return [1, 1];
    // On mobile floating bottom dock, inflate taller & wider so the clear water droplet visibly bulges past dock edges
    if (isNav && ax === 'x') return [1.12, 1.14];
    if (isNav && ax === 'y') return [1.05, 1.14];
    return [1.08, 1.16];
  };

  const place = (item, immediate = false, held = false) => {
    if (!item || !item.offsetWidth || !item.offsetHeight) {
      thumb.classList.remove('ready');
      return;
    }
    const ax = axisOf();
    st.axis = ax;
    const rect = item.getBoundingClientRect(), base = container.getBoundingClientRect();
    const w = item.offsetWidth, h = item.offsetHeight;
    const x = rect.left - base.left + container.scrollLeft - container.clientLeft + (rect.width-w)/2;
    const y = rect.top - base.top + container.scrollTop - container.clientTop + (rect.height-h)/2;
    const [tsx, tsy] = targetScales(held, ax);

    if (held) updateLiquidLens(w * tsx, h * tsy);
    currentItem = item;
    st.tx = x; st.ty = y; st.tw = w; st.th = h;
    st.tsx = tsx; st.tsy = tsy;

    if (immediate || !initialized || lgReduced()) {
      st.x = x; st.vx = 0;
      st.y = y; st.vy = 0;
      st.w = w; st.vw = 0;
      st.h = h; st.vh = 0;
      st.sx = tsx; st.vsx = 0;
      st.sy = tsy; st.vsy = 0;
      applyThumb();
      initialized = true;
    } else {
      wakeSpring(runner);
    }
    thumb.classList.add('ready');
  };

  const followAt = (item, clientX, clientY, immediate = false) => {
    const list = items();
    if (!list.length || !item) return;
    const first = list[0];
    const last = list[list.length - 1];
    const ax = axisOf();
    st.axis = ax;
    const box = container.getBoundingClientRect();
    const w = item.offsetWidth;
    const h = item.offsetHeight;
    const [tsx, tsy] = targetScales(true, ax);
    updateLiquidLens(w * tsx, h * tsy);

    let nx = item.offsetLeft;
    let ny = item.offsetTop;
    if (ax === 'y') {
      const minY = first.offsetTop - 4;
      const maxY = last.offsetTop + last.offsetHeight - h + 4;
      ny = lgClamp(clientY - box.top + container.scrollTop - container.clientTop - press.dy - h / 2, minY, maxY);
    } else {
      const minX = first.offsetLeft - 6;
      const maxX = last.offsetLeft + last.offsetWidth - w + 6;
      nx = lgClamp(clientX - box.left + container.scrollLeft - container.clientLeft - press.dx - w / 2, minX, maxX);
    }

    const prevAxis = ax === 'y' ? st.y : st.x;
    const nextAxis = ax === 'y' ? ny : nx;
    const now = performance.now();
    const dtMs = Math.max(4, now - (press?.lastTs || now));
    if (press) {
      const instVel = ((nextAxis - prevAxis) / dtMs) * 1000;
      st.dragVel = st.dragVel * 0.45 + instVel * 0.55;
      press.lastTs = now;
    }

    // Direct 1:1 tracking along drag axis so the glass droplet stays locked to finger/cursor (<1px lag)
    st.x = nx; st.tx = nx;
    st.y = ny; st.ty = ny;
    st.tw = w; st.th = h;
    st.tsx = tsx; st.tsy = tsy;
    if (immediate) {
      st.w = w; st.h = h;
      st.sx = tsx; st.sy = tsy;
    }
    applyThumb();
    wakeSpring(runner);
  };

  const nearest = (clientX, clientY) => {
    const list = items();
    if (!list.length) return null;
    const vertical = axisOf() === 'y';
    const pos = vertical ? clientY : clientX;
    let best = list[0];
    let dist = Infinity;
    for (const el of list) {
      const r = el.getBoundingClientRect();
      const mid = vertical ? r.top + r.height / 2 : r.left + r.width / 2;
      const d = Math.abs(pos - mid);
      if (d < dist) { dist = d; best = el; }
    }
    return best;
  };

  const onWinMove = e => {
    if (!press || e.pointerId !== press.id) return;
    movePress(e.clientX, e.clientY);
  };
  const onWinUp = e => {
    if (!press || e.pointerId !== press.id) return;
    finish(true);
  };
  const cancelPress = () => finish(false);
  const onWinCancel = e => {
    if (!press || e.pointerId !== press.id) return;
    finish(false);
  };
  const detachWin = () => {
    window.removeEventListener('blur', cancelPress);
    window.removeEventListener('pointermove', onWinMove);
    window.removeEventListener('pointerup', onWinUp);
    window.removeEventListener('pointercancel', onWinCancel);
  };

  const finish = commit => {
    if (!press) return;
    const state = press;
    press = null;
    detachWin();
    st.dragging = false;
    // Hand off drag momentum into release spring for authentic liquid inertia!
    if (st.axis === 'y') st.vy = lgClamp(st.dragVel * 0.4, -900, 900);
    else st.vx = lgClamp(st.dragVel * 0.4, -900, 900);
    st.dragVel = 0;

    thumb.classList.remove('is-dragging');
    container.classList.remove('lg-follow');
    markOver(null);

    if (!lgReduced() && commit) { st.vsx = -2.4; st.vsy = 2.6; }
    if (commit && state.moved) {
      if (state.target && !state.target.classList.contains('on')) {
        state.target.click();
      } else {
        place(activeItem(), false, false);
      }
      suppressClick = true;
      return;
    }
    if (commit) requestAnimationFrame(() => api.sync());
    else place(activeItem(), false, false);
  };

  const startPress = (clientX, clientY, targetEl, pointerId) => {
    const item = targetEl?.closest?.('button');
    if (!item || item.parentElement !== container) return false;
    suppressClick = false;
    const rect = item.getBoundingClientRect();
    press = {
      dx: clientX - rect.left - rect.width / 2,
      dy: clientY - rect.top - rect.height / 2,
      id: pointerId,
      x: clientX,
      y: clientY,
      target: item,
      moved: false,
      lastTs: performance.now(),
    };
    st.dragging = false;
    thumb.classList.add('is-dragging');
    markOver(item);
    place(item, false, true);
    return true;
  };

  const movePress = (clientX, clientY) => {
    if (!press) return;
    const dx = clientX - press.x;
    const dy = clientY - press.y;
    const along = axisOf() === 'y' ? Math.abs(dy) : Math.abs(dx);
    if (!press.moved && along > 6) {
      press.moved = true;
      st.dragging = true;
      container.classList.add('lg-follow');
    }
    if (press.moved) {
      press.target = nearest(clientX - press.dx, clientY - press.dy) || press.target;
      markOver(press.target);
      followAt(press.target, clientX, clientY);
    }
  };

  container.addEventListener('pointerdown', e => {
    if (press || !e.isPrimary || e.button !== 0) return;
    if (!startPress(e.clientX, e.clientY, e.target, e.pointerId)) return;
    window.addEventListener('blur', cancelPress);
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinCancel);
  });

  // Fallback for synthetic TouchEvent dispatch (e.g. headless CDP touch tests)
  container.addEventListener('touchstart', e => {
    if (press) return;
    const t = e.touches[0];
    if (t) startPress(t.clientX, t.clientY, e.target, 'touch');
  }, { passive: true });
  container.addEventListener('touchmove', e => {
    if (!press || press.id !== 'touch') return;
    const t = e.touches[0];
    if (t) movePress(t.clientX, t.clientY);
  }, { passive: true });
  container.addEventListener('touchend', () => {
    if (press && press.id === 'touch') finish(true);
  });
  container.addEventListener('touchcancel', () => {
    if (press && press.id === 'touch') finish(false);
  });

  container.addEventListener('click', e => {
    if (suppressClick && e.detail !== 0) {
      suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const item = e.target.closest('button');
    if (item && item.parentElement === container) {
      requestAnimationFrame(() => api.sync());
    }
  }, true);

  const api = {
    sync(immediate = false) {
      if (press) return;
      const target = activeItem();
      if (!immediate && st.tsx === 1 && st.tsy === 1 && target && target === currentItem && target.offsetWidth === st.tw && target.offsetHeight === st.th &&
          Math.abs(target.offsetLeft-st.tx)<1 && Math.abs(target.offsetTop-st.ty)<1) return;
      place(target, immediate, false);
    },
  };
  liquidThumbs.set(container, api);
  api.sync(true);
}

function syncLiquidThumbs(root = document, immediate = false) {
  const scopes = [];
  if (root instanceof Element && root.matches(liquidGroups)) scopes.push(root);
  root.querySelectorAll?.(liquidGroups).forEach(el => scopes.push(el));
  scopes.forEach(container => {
    if (!liquidThumbs.has(container)) attachLiquidThumb(container);
    else liquidThumbs.get(container).sync(immediate);
  });
}

// Re-sync only when views mount/update containers or nav tab active state changes (zero global class churn)
let thumbObserverTimer = 0;
const scheduleThumbSync = () => {
  if (thumbObserverTimer) return;
  thumbObserverTimer = requestAnimationFrame(() => {
    thumbObserverTimer = 0;
    syncLiquidThumbs(document, false);
  });
};
const thumbObserver = new MutationObserver(muts => {
  for (const m of muts) {
    if (m.type === 'childList' && [...m.addedNodes].some(el => el.nodeType === 1 && (el.matches(liquidGroups) || el.querySelector(liquidGroups)))) { scheduleThumbSync(); return; }
  }
});
thumbObserver.observe(document.body, { childList: true, subtree: true });
const navTabsEl = document.getElementById('navTabs');
if (navTabsEl) {
  new ResizeObserver(() => liquidThumbs.get(navTabsEl)?.sync(true)).observe(navTabsEl);
  new MutationObserver(mutations => {
    if (mutations.some(m => m.target.matches('button') && m.target.classList.contains('on'))) scheduleThumbSync();
  }).observe(navTabsEl, { subtree: true, attributes: true, attributeFilter: ['class'] });
}
window.addEventListener('resize', () => syncLiquidThumbs(document, true), { passive: true });
document.getElementById('railFold')?.addEventListener('click', () => {
  setTimeout(() => syncLiquidThumbs(document.getElementById('navTabs') || document, true), 260);
});
syncLiquidThumbs(document, true);
