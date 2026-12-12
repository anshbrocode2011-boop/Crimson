import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';
import { transform as lightningTransform } from 'lightningcss';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Unwraps `@layer name { ... }` blocks and strips bare `@layer a, b;` declarations
 * while preserving exact source order so older browsers (Chrome 68–98, Samsung Internet 9–17)
 * parse all Tailwind v4 utility rules instead of discarding `@layer` blocks.
 */
function unwrapCssLayers(css: string): string {
  let out = '';
  let i = 0;
  const len = css.length;

  while (i < len) {
    if (css.startsWith('@layer', i) && (i === 0 || /[\s{};}]/.test(css[i - 1]))) {
      const afterKw = css[i + 6];
      if (afterKw === ' ' || afterKw === '\t' || afterKw === '\n' || afterKw === '{') {
        let j = i + 6;
        while (j < len && css[j] !== '{' && css[j] !== ';') {
          j++;
        }
        if (j < len && css[j] === ';') {
          // Bare `@layer theme, base, components, utilities;` -> remove
          i = j + 1;
          continue;
        }
        if (j < len && css[j] === '{') {
          // Balanced brace extraction of `@layer foo { ... }`
          let depth = 1;
          let k = j + 1;
          while (k < len && depth > 0) {
            const ch = css[k];
            if (ch === '"' || ch === "'") {
              const quote = ch;
              k++;
              while (k < len && css[k] !== quote) {
                if (css[k] === '\\') k++;
                k++;
              }
            } else if (ch === '{') {
              depth++;
            } else if (ch === '}') {
              depth--;
              if (depth === 0) break;
            }
            k++;
          }
          const inner = css.slice(j + 1, k);
          out += unwrapCssLayers(inner);
          i = k + 1;
          continue;
        }
      }
    }
    out += css[i];
    i++;
  }
  return out;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) ? null : [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) ? null : [r, g, b];
  }
  return null;
}

/**
 * Adds static `rgba(...)` fallbacks before `color-mix(in oklab, var(--color-...) P%, transparent)`
 * declarations so Chrome < 111 / Samsung Internet < 21 render translucent backgrounds & borders accurately.
 */
function injectColorMixFallbacks(css: string): string {
  const varRgb = new Map<string, [number, number, number]>();
  varRgb.set('--color-white', [255, 255, 255]);
  varRgb.set('--color-black', [0, 0, 0]);

  const varDeclRe = /(--color-[a-zA-Z0-9_-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\b/g;
  let m: RegExpExecArray | null;
  while ((m = varDeclRe.exec(css)) !== null) {
    const rgb = hexToRgb(m[2]);
    if (rgb) varRgb.set(m[1], rgb);
  }

  // Match CSS declarations using color-mix(in oklab, <color> <pct>%, transparent)
  return css.replace(
    /([a-zA-Z-]+)\s*:\s*(color-mix\(\s*in\s+oklab\s*,\s*(var\((--[a-zA-Z0-9_-]+)\)|#[0-9a-fA-F]{3,6}|currentcolor|currentColor)\s+([0-9.]+)%\s*,\s*transparent\s*\))/g,
    (full, prop: string, expr: string, colorToken: string, varName: string | undefined, pctStr: string) => {
      const alpha = Math.max(0, Math.min(1, parseFloat(pctStr) / 100));
      let rgb: [number, number, number] | null = null;
      if (varName) {
        rgb = varRgb.get(varName) || null;
      } else if (colorToken.startsWith('#')) {
        rgb = hexToRgb(colorToken);
      } else if (colorToken.toLowerCase() === 'currentcolor') {
        rgb = [148, 163, 184];
      }
      if (!rgb) return full;
      const alphaFmt = Number(alpha.toFixed(3));
      return `${prop}:rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alphaFmt});${prop}:${expr}`;
    }
  );
}

/**
 * Adds standard `transform:` fallbacks for individual transform properties (`scale:`, `rotate:`, `translate:`)
 * that Chrome < 104 / Samsung Internet < 20 do not support, and removes `:where(...)` around space-y utilities.
 */
function downlevelModernSelectorsAndTransforms(css: string): string {
  let result = css;

  // 1. Remove `:where(...)` wrapper on Tailwind space-y/space-x utilities (Chrome < 88 ignores :where)
  result = result.replace(/:where\((\.space-[xy]-[^)]+)\)/g, '$1');

  // 2. Downlevel Tailwind v4 `.foo:is(:where(.group):hover *)` -> `.group:hover .foo`
  result = result.replace(/([^\s,{};]+):is\(:where\(\.group\):hover \*\)/g, '.group:hover $1');

  // 3. Unwrap Tailwind's `@supports (((-webkit-hyphens:none))...)` property-initializer wrapper
  //    so `--tw-border-style`, `--tw-shadow`, `--tw-translate-*` are initialized on ALL legacy browsers
  result = result.replace(
    /@supports\s*\(\(\(-webkit-hyphens:\s*none\)\)\s*and\s*\(not\s*\(margin-trim:\s*inline\)\)\)\s*or\s*\(\(-moz-orient:\s*inline\)\s*and\s*\(not\s*\(color:\s*rgb\(from\s+red\s+r\s+g\s+b\)\)\)\)\s*\{([\s\S]*?\})\s*\}/g,
    '$1'
  );

  // 4. Replace individual `scale:`, `rotate:`, `translate:` with standard `transform:`
  //    (replacing instead of duplicating prevents double-transforms on Chrome 104+ while enabling Chrome 68+)
  result = result.replace(
    /([{;]\s*)scale:\s*([0-9.]+)\s*(?=[;}])/g,
    '$1transform:scale($2)'
  );
  result = result.replace(
    /([{;]\s*)scale:\s*var\(--tw-scale-x\)\s+var\(--tw-scale-y\)\s*(?=[;}])/g,
    '$1transform:scale(var(--tw-scale-x,1),var(--tw-scale-y,1))'
  );
  result = result.replace(
    /([{;]\s*)rotate:\s*(-?[0-9.]+deg)\s*(?=[;}])/g,
    '$1transform:rotate($2)'
  );
  result = result.replace(
    /([{;]\s*)translate:\s*var\(--tw-translate-x\)\s+var\(--tw-translate-y\)\s*(?=[;}])/g,
    '$1transform:translate(var(--tw-translate-x,0),var(--tw-translate-y,0))'
  );

  return result;
}

function downlevelCssForLegacyBrowsers(rawCss: string, filename: string, minify: boolean): string {
  try {
    const transformed = lightningTransform({
      filename,
      code: Buffer.from(rawCss),
      minify,
      targets: {
        chrome: 68 << 16,
        samsung: 9 << 16,
        android: 68 << 16,
        safari: 12 << 16,
      },
      errorRecovery: true,
    });
    let css = transformed.code.toString();
    css = unwrapCssLayers(css);
    css = injectColorMixFallbacks(css);
    css = downlevelModernSelectorsAndTransforms(css);
    return css;
  } catch {
    return rawCss;
  }
}

function legacyCompatCssPlugin(): Plugin {
  return {
    name: 'legacy-compat-css',
    transform(code, id) {
      const cleanId = id.split('?')[0];
      if (!cleanId.endsWith('.css') || cleanId.includes('katex')) {
        return null;
      }
      // Never pass Vite-wrapped JS CSS modules into lightningcss
      if (code.includes('__vite__css') || code.includes('__vite__updateStyle')) {
        return null;
      }
      return {
        code: downlevelCssForLegacyBrowsers(code, id, false),
        map: null,
      };
    },
    generateBundle(_options, bundle) {
      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === 'asset' && fileName.endsWith('.css') && typeof chunk.source === 'string') {
          chunk.source = downlevelCssForLegacyBrowsers(chunk.source, fileName, true);
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), legacyCompatCssPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    // Downlevel modern JS syntax (?. , ?? , etc.) so Samsung Galaxy J2 Core / Android 8 Go browsers execute cleanly
    oxc: {
      target: 'chrome68',
    },
    build: {
      target: ['chrome68', 'safari12', 'es2018'],
      cssTarget: 'chrome68',
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
