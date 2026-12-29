/**
 * Human-motion input engine built strictly on real browser-trusted (isTrusted: true)
 * Playwright/CDP mouse, wheel, and keyboard events.
 */

export const SPEED_PROFILES = {
  natural: {
    stepDelayMs: [6, 15],
    hoverDwellMs: [60, 140],
    clickHoldMs: [40, 95],
    typeDelayMs: [35, 90],
    scrollTickDelayMs: [16, 38],
  },
  fast: {
    stepDelayMs: [3, 7],
    hoverDwellMs: [25, 55],
    clickHoldMs: [20, 45],
    typeDelayMs: [15, 38],
    scrollTickDelayMs: [10, 22],
  },
  careful: {
    stepDelayMs: [10, 22],
    hoverDwellMs: [120, 250],
    clickHoldMs: [65, 130],
    typeDelayMs: [65, 135],
    scrollTickDelayMs: [26, 55],
  },
};

export function getProfile(speed = 'natural') {
  return SPEED_PROFILES[speed] || SPEED_PROFILES.natural;
}

export function randBetween(min, max) {
  return min + Math.random() * (max - min);
}

export function randInt(min, max) {
  return Math.round(randBetween(min, max));
}

export function sleep(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Minimum-jerk velocity profile: zero velocity and acceleration at start and end.
 */
export function minJerkEase(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c * (10 + c * (-15 + 6 * c));
}

function cubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

/**
 * Generate a smooth, slightly curved cubic Bezier path between two points.
 */
export function generateCurvedPath(from, to, opts = {}) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 1.5) {
    return [{ x: Math.round(to.x * 10) / 10, y: Math.round(to.y * 10) / 10 }];
  }

  const baseSteps = Math.max(10, Math.min(48, Math.round(dist / 18)));
  const steps = Math.max(opts.minSteps || 0, opts.steps || baseSteps);

  // Unit perpendicular vector for organic curvature
  const nx = -dy / dist;
  const ny = dx / dist;
  const sign = Math.random() < 0.5 ? -1 : 1;

  // Guarantee gentle non-collinear arc for moves > 30px
  const arcMag =
    dist > 30
      ? Math.max(10, Math.min(90, dist * randBetween(0.11, 0.22)))
      : dist * randBetween(0.05, 0.14);

  const c1T = randBetween(0.24, 0.36);
  const c2T = randBetween(0.64, 0.78);
  const c1Offset = sign * arcMag * randBetween(0.75, 1.15);
  const c2Offset = sign * arcMag * randBetween(0.45, 1.05);

  const p1 = {
    x: from.x + dx * c1T + nx * c1Offset,
    y: from.y + dy * c1T + ny * c1Offset,
  };
  const p2 = {
    x: from.x + dx * c2T + nx * c2Offset,
    y: from.y + dy * c2T + ny * c2Offset,
  };

  const points = [];
  for (let i = 1; i <= steps; i++) {
    const rawT = i / steps;
    const easedT = minJerkEase(rawT);
    const pt = cubicBezier(from, p1, p2, to, easedT);
    // Tiny hand jitter in the middle of the path only
    const jitterScale = Math.sin(rawT * Math.PI) * (dist > 40 ? 0.65 : 0.2);
    const jx = i === steps ? 0 : randBetween(-jitterScale, jitterScale);
    const jy = i === steps ? 0 : randBetween(-jitterScale, jitterScale);
    points.push({
      x: i === steps ? to.x : Math.round((pt.x + jx) * 10) / 10,
      y: i === steps ? to.y : Math.round((pt.y + jy) * 10) / 10,
    });
  }

  return points;
}

/**
 * Pick an interior point inside [0.30..0.70] of a bounding box.
 */
export function randomPointInBox(box) {
  const rx = randBetween(0.3, 0.7);
  const ry = randBetween(0.3, 0.7);
  return {
    x: Math.round((box.x + box.width * rx) * 10) / 10,
    y: Math.round((box.y + box.height * ry) * 10) / 10,
  };
}

/**
 * Ensure or remove the optional visual cursor overlay in the page DOM.
 * Purely visual (pointer-events: none); silently no-ops during navigation.
 */
export async function ensureCursorOverlay(page, showCursor) {
  try {
    await page.evaluate((visible) => {
      const id = '__hb_cursor_root';
      const existing = document.getElementById(id);
      if (!visible) {
        if (existing) existing.remove();
        return;
      }
      if (existing) return;
      const root = document.createElement('div');
      root.id = id;
      root.setAttribute('aria-hidden', 'true');
      root.style.cssText = [
        'position: fixed',
        'left: 0px',
        'top: 0px',
        'width: 20px',
        'height: 20px',
        'margin-left: -10px',
        'margin-top: -10px',
        'border-radius: 9999px',
        'border: 2px solid #0ea5e9',
        'background: rgba(14, 165, 233, 0.22)',
        'box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.45)',
        'pointer-events: none',
        'z-index: 2147483647',
        'user-select: none',
        'transform: translate3d(120px, 120px, 0) scale(1)',
        'transition: transform 40ms linear, background 120ms ease, border-color 120ms ease',
        'will-change: transform',
      ].join(';');
      const dot = document.createElement('div');
      dot.style.cssText = [
        'position: absolute',
        'left: 50%',
        'top: 50%',
        'width: 4px',
        'height: 4px',
        'margin-left: -2px',
        'margin-top: -2px',
        'border-radius: 9999px',
        'background: #0f172a',
        'pointer-events: none',
      ].join(';');
      root.appendChild(dot);
      (document.documentElement || document.body)?.appendChild(root);
    }, Boolean(showCursor));
  } catch {
    // Ignore transient navigation/context errors
  }
}

export async function updateCursorOverlay(page, x, y, state = 'idle') {
  try {
    await page.evaluate(
      ({ px, py, cursorState }) => {
        const root = document.getElementById('__hb_cursor_root');
        if (!root) return;
        const scale = cursorState === 'down' ? 0.72 : cursorState === 'hover' ? 1.18 : 1;
        root.style.transform = `translate3d(${px}px, ${py}px, 0) scale(${scale})`;
        if (cursorState === 'down') {
          root.style.borderColor = '#f97316';
          root.style.background = 'rgba(249, 115, 22, 0.35)';
        } else {
          root.style.borderColor = '#0ea5e9';
          root.style.background = 'rgba(14, 165, 233, 0.22)';
        }
      },
      { px: x, py: y, cursorState: state }
    );
  } catch {
    // Ignore transient navigation/context errors
  }
}

async function getViewportSize(page) {
  const vp = page.viewportSize();
  if (vp && vp.width > 0 && vp.height > 0) return vp;
  try {
    return await page.evaluate(() => ({
      width: window.innerWidth || 1280,
      height: window.innerHeight || 720,
    }));
  } catch {
    return { width: 1280, height: 720 };
  }
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export async function humanMove(page, cursorState, targetX, targetY, opts = {}) {
  const profile = getProfile(opts.speed);
  const vp = await getViewportSize(page);
  const dest = {
    x: clamp(targetX, 1, Math.max(1, vp.width - 1)),
    y: clamp(targetY, 1, Math.max(1, vp.height - 1)),
  };

  const from = {
    x: typeof cursorState.x === 'number' ? cursorState.x : 120,
    y: typeof cursorState.y === 'number' ? cursorState.y : 120,
  };

  const showCursor = Boolean(opts.showCursor);
  if (showCursor) {
    await ensureCursorOverlay(page, true);
  }

  const path = generateCurvedPath(from, dest, {
    minSteps: opts.minSteps,
    steps: opts.steps,
  });

  for (let i = 0; i < path.length; i++) {
    const pt = path[i];
    await page.mouse.move(pt.x, pt.y);
    cursorState.x = pt.x;
    cursorState.y = pt.y;
    if (showCursor && (i === path.length - 1 || i % 2 === 0)) {
      await updateCursorOverlay(page, pt.x, pt.y, opts.visualState || 'idle');
    }
    const [dMin, dMax] = profile.stepDelayMs;
    await sleep(randBetween(dMin, dMax));
  }

  return dest;
}

export async function scrollElementIntoViewSmooth(page, cursorState, locator, opts = {}) {
  await locator.waitFor({ state: 'visible', timeout: opts.timeoutMs || 15000 });
  const vp = await getViewportSize(page);
  let box = await locator.boundingBox();
  if (!box) {
    await locator.scrollIntoViewIfNeeded({ timeout: opts.timeoutMs || 15000 });
    box = await locator.boundingBox();
    return box;
  }

  const topSafe = 50;
  const bottomSafe = vp.height - 50;
  const isComfortablyVisible =
    box.y >= topSafe && box.y + Math.min(box.height, 80) <= bottomSafe && box.x >= 0 && box.x < vp.width;

  if (isComfortablyVisible) return box;

  const targetCenterY = box.y + box.height / 2;
  const deltaY = Math.round(targetCenterY - vp.height / 2);

  if (Math.abs(deltaY) > 10 && Math.abs(deltaY) < 2600) {
    await humanScroll(page, cursorState, {
      deltaY,
      speed: opts.speed,
      showCursor: opts.showCursor,
    });
    await sleep(randBetween(40, 90));
    box = await locator.boundingBox();
  }

  if (!box || box.y < 10 || box.y > vp.height - 10) {
    await locator.scrollIntoViewIfNeeded({ timeout: opts.timeoutMs || 15000 });
    await sleep(randBetween(40, 80));
    box = await locator.boundingBox();
  }

  return box;
}

function isLocator(value) {
  return value && typeof value.boundingBox === 'function';
}

async function resolveTargetPoint(page, cursorState, target, opts = {}) {
  if (isLocator(target)) {
    const box = await scrollElementIntoViewSmooth(page, cursorState, target, opts);
    if (!box) throw new Error('Target element has no visible bounding box');
    return randomPointInBox(box);
  }
  if (target && typeof target.x === 'number' && typeof target.y === 'number') {
    return { x: target.x, y: target.y };
  }
  throw new Error('Invalid motion target: provide a locator or { x, y } coordinates');
}

export async function humanHover(page, cursorState, target, opts = {}) {
  const profile = getProfile(opts.speed);
  const pt = await resolveTargetPoint(page, cursorState, target, opts);
  const finalPt = await humanMove(page, cursorState, pt.x, pt.y, {
    ...opts,
    visualState: 'hover',
  });
  const dwell = typeof opts.dwellMs === 'number' ? opts.dwellMs : 250;
  await sleep(Math.max(dwell, randBetween(profile.hoverDwellMs[0], profile.hoverDwellMs[1])));
  return finalPt;
}

export async function humanClick(page, cursorState, target, opts = {}) {
  const profile = getProfile(opts.speed);
  const button = opts.button || 'left';
  const clickCount = Math.max(1, Math.min(3, opts.clickCount || 1));

  const pt = await resolveTargetPoint(page, cursorState, target, opts);
  const finalPt = await humanMove(page, cursorState, pt.x, pt.y, {
    ...opts,
    visualState: 'hover',
  });

  await sleep(randBetween(profile.hoverDwellMs[0], profile.hoverDwellMs[1]));

  for (let i = 0; i < clickCount; i++) {
    if (opts.showCursor) {
      await updateCursorOverlay(page, finalPt.x, finalPt.y, 'down');
    }
    await page.mouse.down({ button, clickCount: i + 1 });
    await sleep(randBetween(profile.clickHoldMs[0], profile.clickHoldMs[1]));
    await page.mouse.up({ button, clickCount: i + 1 });
    if (opts.showCursor) {
      await updateCursorOverlay(page, finalPt.x, finalPt.y, 'idle');
    }
    if (i < clickCount - 1) {
      await sleep(randBetween(55, 110));
    }
  }

  return finalPt;
}

export async function humanDrag(page, cursorState, source, destination, opts = {}) {
  const profile = getProfile(opts.speed);
  const fromPt = await resolveTargetPoint(page, cursorState, source, opts);
  await humanMove(page, cursorState, fromPt.x, fromPt.y, {
    ...opts,
    visualState: 'hover',
  });
  await sleep(randBetween(profile.hoverDwellMs[0], profile.hoverDwellMs[1]));

  if (opts.showCursor) {
    await updateCursorOverlay(page, cursorState.x, cursorState.y, 'down');
  }
  await page.mouse.down({ button: 'left' });
  await sleep(randBetween(80, 150));

  const toPt = await resolveTargetPoint(page, cursorState, destination, opts);
  const finalPt = await humanMove(page, cursorState, toPt.x, toPt.y, {
    ...opts,
    minSteps: 18,
    visualState: 'down',
  });

  await sleep(randBetween(70, 140));
  await page.mouse.up({ button: 'left' });
  if (opts.showCursor) {
    await updateCursorOverlay(page, finalPt.x, finalPt.y, 'idle');
  }

  return { from: fromPt, to: finalPt };
}

export async function humanType(page, cursorState, text, opts = {}) {
  const profile = getProfile(opts.speed);

  if (opts.target) {
    await humanClick(page, cursorState, opts.target, opts);
    await sleep(randBetween(50, 110));
  }

  if (opts.clear) {
    await page.keyboard.press('Control+a');
    await sleep(randBetween(45, 95));
    await page.keyboard.press('Backspace');
    await sleep(randBetween(55, 120));
  }

  const chars = Array.from(String(text));
  for (const ch of chars) {
    if (ch === '\r') continue;
    if (ch === '\n') {
      await page.keyboard.press('Enter');
    } else if (ch === '\t') {
      await page.keyboard.press('Tab');
    } else {
      await page.keyboard.type(ch);
    }

    let delay = randBetween(profile.typeDelayMs[0], profile.typeDelayMs[1]);
    if (ch === ' ' || ch === ',' || ch === '.' || ch === ';' || ch === ':' || ch === '!' || ch === '?') {
      delay += randBetween(25, 70);
    }
    await sleep(delay);
  }

  if (opts.submit) {
    await sleep(randBetween(80, 160));
    await page.keyboard.press('Enter');
  }

  return { typedLength: chars.length };
}

export async function humanScroll(page, cursorState, opts = {}) {
  const profile = getProfile(opts.speed);
  const deltaX = Number(opts.deltaX || 0);
  const deltaY = Number(opts.deltaY ?? 480);

  if (opts.target) {
    const pt = await resolveTargetPoint(page, cursorState, opts.target, opts);
    await humanMove(page, cursorState, pt.x, pt.y, {
      ...opts,
      visualState: 'idle',
    });
    await sleep(randBetween(35, 80));
  }

  const totalDist = Math.hypot(deltaX, deltaY);
  if (totalDist < 1) return { deltaX: 0, deltaY: 0, steps: 0 };

  const steps = opts.steps || Math.max(6, Math.min(20, Math.round(totalDist / 70)));

  // Smooth bell-shaped weights normalized to sum exactly to 1
  const weights = [];
  let weightSum = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const w = 0.25 + Math.sin(t * Math.PI);
    weights.push(w);
    weightSum += w;
  }

  let sentX = 0;
  let sentY = 0;
  for (let i = 0; i < steps; i++) {
    const isLast = i === steps - 1;
    const stepDx = isLast ? deltaX - sentX : Math.round((deltaX * weights[i]) / weightSum);
    const stepDy = isLast ? deltaY - sentY : Math.round((deltaY * weights[i]) / weightSum);
    sentX += stepDx;
    sentY += stepDy;
    if (stepDx !== 0 || stepDy !== 0) {
      await page.mouse.wheel(stepDx, stepDy);
    }
    await sleep(randBetween(profile.scrollTickDelayMs[0], profile.scrollTickDelayMs[1]));
  }

  return { deltaX: sentX, deltaY: sentY, steps };
}
