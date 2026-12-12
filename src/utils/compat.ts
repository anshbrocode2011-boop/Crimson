/**
 * Cross-browser compatibility helpers & lightweight polyfills
 * Ensures smooth operation on older Android Go / Samsung Galaxy J2 Core browsers
 * (Chrome 68+, Samsung Internet 9+, Android System WebView) as well as modern desktop & TV browsers.
 */

export function installLegacyPolyfills(): void {
  // String.prototype.replaceAll (Chrome < 85 / Samsung Internet < 14)
  if (typeof String.prototype.replaceAll !== 'function') {
    Object.defineProperty(String.prototype, 'replaceAll', {
      configurable: true,
      writable: true,
      value: function replaceAll(
        this: string,
        searchValue: string | RegExp,
        replaceValue: string | ((substring: string, ...args: any[]) => string)
      ): string {
        const str = String(this);
        if (searchValue instanceof RegExp) {
          if (!searchValue.global) {
            throw new TypeError('String.prototype.replaceAll called with a non-global RegExp argument');
          }
          return str.replace(searchValue, replaceValue as any);
        }
        const searchStr = String(searchValue);
        if (searchStr === '') {
          return str.split('').join(typeof replaceValue === 'function' ? replaceValue('', 0, str) : replaceValue);
        }
        if (typeof replaceValue === 'function') {
          const escaped = searchStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return str.replace(new RegExp(escaped, 'g'), replaceValue as any);
        }
        return str.split(searchStr).join(String(replaceValue));
      },
    });
  }

  // Array.prototype.at (Chrome < 92 / Samsung Internet < 16)
  if (typeof Array.prototype.at !== 'function') {
    Object.defineProperty(Array.prototype, 'at', {
      configurable: true,
      writable: true,
      value: function at<T>(this: T[], index: number): T | undefined {
        const len = this.length;
        const k = index >= 0 ? index : len + index;
        if (k < 0 || k >= len) return undefined;
        return this[k];
      },
    });
  }

  // Object.hasOwn (Chrome < 93 / Samsung Internet < 17)
  if (typeof (Object as any).hasOwn !== 'function') {
    (Object as any).hasOwn = function hasOwn(obj: object, prop: PropertyKey): boolean {
      return Object.prototype.hasOwnProperty.call(obj, prop);
    };
  }

  // queueMicrotask (Chrome < 71)
  if (typeof window !== 'undefined' && typeof (window as any).queueMicrotask !== 'function') {
    (window as any).queueMicrotask = function queueMicrotask(cb: () => void) {
      Promise.resolve()
        .then(cb)
        .catch((err) => {
          setTimeout(() => {
            throw err;
          }, 0);
        });
    };
  }

  // Detect flexbox `gap` support (missing on Chrome < 84 / Samsung Internet < 14 / Safari < 14.1)
  if (typeof document !== 'undefined' && document.documentElement) {
    try {
      const flex = document.createElement('div');
      flex.style.display = 'flex';
      flex.style.flexDirection = 'column';
      flex.style.rowGap = '1px';
      flex.appendChild(document.createElement('div'));
      flex.appendChild(document.createElement('div'));
      const parent = document.body || document.documentElement;
      parent.appendChild(flex);
      const isSupported = flex.scrollHeight === 1;
      parent.removeChild(flex);
      if (!isSupported) {
        document.documentElement.classList.add('no-flex-gap');
      }
    } catch {
      // Ignore DOM measurement errors
    }
  }
}

/**
 * Reliable clipboard copy with execCommand fallback for older Android/Samsung browsers
 * and non-HTTPS WebViews where navigator.clipboard is unavailable.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  if (typeof document === 'undefined') return false;

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const safeStorage = {
  getItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore quota / private-mode storage errors
    }
  },
  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  },
};

export function getSafeTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function isCompactLowPowerDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const smallViewport = window.innerWidth <= 480 || window.innerHeight <= 660;
  const lowCores = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 4) <= 4;
  const lowRam = typeof navigator !== 'undefined' && typeof (navigator as any).deviceMemory === 'number' && (navigator as any).deviceMemory <= 2;
  const oldAndroidUa = typeof navigator !== 'undefined' && /Android\s+[4-9]\b|SM-J2|SamsungBrowser\/([1-9]|1[0-6])\./i.test(navigator.userAgent || '');
  return smallViewport || lowRam || oldAndroidUa || (lowCores && window.innerWidth < 768);
}
