/**
 * Lightweight DOM snapshot & resilient element resolution for LLM agents.
 * Also performs purely passive detection of login/2FA/CAPTCHA widgets so the AI
 * knows when to pause and hand off to a human in headed mode (never to bypass them).
 */

export async function captureSnapshot(page, { maxElements = 150, maxTextChars = 4000 } = {}) {
  const result = await page.evaluate(
    ({ limit, textLimit }) => {
      // Clear previous refs
      document.querySelectorAll('[data-hb-ref]').forEach((el) => {
        el.removeAttribute('data-hb-ref');
      });

      const cursorRoot = document.getElementById('__hb_cursor_root');

      const isVisible = (el) => {
        if (!el || !(el instanceof Element)) return false;
        if (cursorRoot && (el === cursorRoot || cursorRoot.contains(el))) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return false;
        return true;
      };

      const getLabel = (el) => {
        const aria = el.getAttribute('aria-label');
        if (aria && aria.trim()) return aria.trim();
        const labelledBy = el.getAttribute('aria-labelledby');
        if (labelledBy) {
          const text = labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent || '')
            .join(' ')
            .trim();
          if (text) return text;
        }
        if (el.id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (lbl && lbl.textContent?.trim()) return lbl.textContent.trim();
        }
        const placeholder = el.getAttribute('placeholder');
        const title = el.getAttribute('title');
        const tag = el.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') {
          if (el.value && el.type !== 'password' && tag === 'input' && ['button', 'submit', 'reset'].includes(el.type)) {
            return String(el.value).trim();
          }
          return (placeholder || title || el.getAttribute('name') || '').trim();
        }
        const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        return (txt || placeholder || title || el.getAttribute('alt') || '').trim().slice(0, 120);
      };

      const inferRole = (el) => {
        const explicit = el.getAttribute('role');
        if (explicit) return explicit;
        const tag = el.tagName.toLowerCase();
        if (tag === 'a' && el.hasAttribute('href')) return 'link';
        if (tag === 'button' || tag === 'summary') return 'button';
        if (tag === 'select') return 'combobox';
        if (tag === 'textarea') return 'textbox';
        if (tag === 'input') {
          const type = (el.getAttribute('type') || 'text').toLowerCase();
          if (type === 'checkbox') return 'checkbox';
          if (type === 'radio') return 'radio';
          if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
          return 'textbox';
        }
        if (el.getAttribute('contenteditable') === 'true') return 'textbox';
        return tag;
      };

      const selector = [
        'a[href]',
        'button',
        'input',
        'textarea',
        'select',
        'summary',
        '[role="button"]',
        '[role="link"]',
        '[role="textbox"]',
        '[role="combobox"]',
        '[role="checkbox"]',
        '[role="radio"]',
        '[role="tab"]',
        '[role="menuitem"]',
        '[contenteditable="true"]',
        '[tabindex]:not([tabindex="-1"])',
      ].join(',');

      const candidates = Array.from(document.querySelectorAll(selector));
      const elements = [];
      let refIdx = 1;

      for (const el of candidates) {
        if (elements.length >= limit) break;
        if (!isVisible(el)) continue;
        const tag = el.tagName.toLowerCase();
        const type = tag === 'input' ? (el.getAttribute('type') || 'text').toLowerCase() : undefined;
        if (type === 'hidden') continue;

        const rect = el.getBoundingClientRect();
        const ref = `e${refIdx++}`;
        el.setAttribute('data-hb-ref', ref);

        const role = inferRole(el);
        const name = getLabel(el);
        const placeholder = el.getAttribute('placeholder') || undefined;
        const href = tag === 'a' ? (el.getAttribute('href') || '').slice(0, 140) : undefined;
        const value =
          (tag === 'input' || tag === 'textarea' || tag === 'select') && type !== 'password'
            ? String(el.value || '').slice(0, 80)
            : undefined;
        const checked =
          tag === 'input' && (type === 'checkbox' || type === 'radio') ? Boolean(el.checked) : undefined;
        const disabled = Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true');

        elements.push({
          ref,
          role,
          tag,
          type,
          name,
          placeholder,
          href,
          value,
          checked,
          disabled,
          box: {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
        });
      }

      // Passive handoff detection (never attempts to bypass)
      const handoffHints = [];
      const passwordInputs = Array.from(document.querySelectorAll('input[type="password"]')).filter(isVisible);
      if (passwordInputs.length > 0) {
        handoffHints.push('Visible password field detected — pause for user login if credentials are required.');
      }

      const otpInputs = Array.from(
        document.querySelectorAll(
          'input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="totp" i], input[name*="2fa" i], input[id*="otp" i], input[id*="2fa" i], input[placeholder*="code" i]'
        )
      ).filter(isVisible);
      if (otpInputs.length > 0) {
        handoffHints.push('Possible 2FA/OTP verification field detected — ask the user to complete verification.');
      }

      const captchaIframes = Array.from(document.querySelectorAll('iframe[src]')).filter((f) => {
        if (!isVisible(f)) return false;
        const src = (f.getAttribute('src') || '').toLowerCase();
        return (
          src.includes('recaptcha') ||
          src.includes('hcaptcha') ||
          src.includes('challenges.cloudflare.com') ||
          src.includes('turnstile')
        );
      });
      if (captchaIframes.length > 0) {
        handoffHints.push(
          'Visible CAPTCHA/challenge widget detected — stop automation and let the user complete it in headed Chrome.'
        );
      }

      const bodyText = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, textLimit);

      return {
        url: location.href,
        title: document.title,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        elements,
        textExcerpt: bodyText,
        handoffHints,
      };
    },
    { limit: maxElements, textLimit: maxTextChars }
  );

  const lines = [
    `URL: ${result.url}`,
    `Title: ${result.title || '(untitled)'}`,
    `Viewport: ${result.viewport.width}x${result.viewport.height}`,
  ];

  if (result.handoffHints.length > 0) {
    lines.push('', 'HANDOFF HINTS:');
    for (const hint of result.handoffHints) {
      lines.push(`- ${hint}`);
    }
  }

  lines.push('', `Interactive Elements (${result.elements.length}):`);
  for (const el of result.elements) {
    const parts = [`[${el.ref}]`, el.role];
    if (el.type && el.type !== el.role) parts.push(`type=${el.type}`);
    if (el.name) parts.push(`"${el.name}"`);
    if (el.value) parts.push(`value="${el.value}"`);
    if (el.checked !== undefined) parts.push(el.checked ? 'checked' : 'unchecked');
    if (el.disabled) parts.push('disabled');
    if (el.href) parts.push(`-> ${el.href}`);
    parts.push(`@${el.box.x},${el.box.y} (${el.box.width}x${el.box.height})`);
    lines.push(parts.join(' '));
  }

  if (result.textExcerpt) {
    lines.push('', 'Visible Text Excerpt:', result.textExcerpt);
  }

  return {
    ...result,
    formatted: lines.join('\n'),
  };
}

/**
 * Resolve a target element locator with resilient fallback to cached snapshot metadata.
 */
export async function resolveLocator(page, refCache, { ref, selector, text, role } = {}) {
  if (ref) {
    const byAttr = page.locator(`[data-hb-ref="${ref}"]`).first();
    if ((await byAttr.count()) > 0) {
      return byAttr;
    }
    const cached = refCache?.get(ref);
    if (cached) {
      if (cached.role && cached.name) {
        const byRole = page.getByRole(cached.role, { name: cached.name }).first();
        if ((await byRole.count()) > 0) return byRole;
      }
      if (cached.placeholder) {
        const byPh = page.getByPlaceholder(cached.placeholder).first();
        if ((await byPh.count()) > 0) return byPh;
      }
      if (cached.name) {
        const byText = page.getByText(cached.name).first();
        if ((await byText.count()) > 0) return byText;
      }
    }
    throw new Error(`Element ref "${ref}" not found. Call browser_snapshot again to refresh refs.`);
  }

  if (selector) {
    return page.locator(selector).first();
  }

  if (role) {
    return page.getByRole(role, text ? { name: text } : undefined).first();
  }

  if (text) {
    return page.getByText(text).first();
  }

  throw new Error('Specify a target via ref, selector, role, text, or x/y coordinates.');
}
