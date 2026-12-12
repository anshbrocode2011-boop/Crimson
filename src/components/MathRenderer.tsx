import React, { useMemo, useState } from 'react';
import katex from 'katex';
import { Copy, Check } from 'lucide-react';
import { copyTextToClipboard } from '../utils/compat';

interface MathRendererProps {
  math: string;
  displayMode?: boolean;
  isLight?: boolean;
  className?: string;
}

const KATEX_MACROS: Record<string, string> = {
  '\\R': '\\mathbb{R}',
  '\\N': '\\mathbb{N}',
  '\\Z': '\\mathbb{Z}',
  '\\Q': '\\mathbb{Q}',
  '\\C': '\\mathbb{C}',
  '\\degree': '^{\\circ}',
  '\\implies': '\\Rightarrow',
  '\\iff': '\\Leftrightarrow',
};

/**
 * Normalizes LLM-generated LaTeX and mixed Unicode/Markdown math into clean KaTeX syntax.
 */
export function sanitizeLatexForKatex(input: string): string {
  let raw = input.trim();

  // Iteratively strip redundant outer math delimiters if double-wrapped
  for (let pass = 0; pass < 2; pass++) {
    if (raw.startsWith('$$') && raw.endsWith('$$') && raw.length > 4) {
      raw = raw.slice(2, -2).trim();
    } else if (raw.startsWith('\\[') && raw.endsWith('\\]') && raw.length > 4) {
      raw = raw.slice(2, -2).trim();
    } else if (raw.startsWith('\\(') && raw.endsWith('\\)') && raw.length > 4) {
      raw = raw.slice(2, -2).trim();
    } else if (raw.startsWith('$') && raw.endsWith('$') && raw.length > 2 && !raw.endsWith('\\$')) {
      raw = raw.slice(1, -1).trim();
    }
  }

  // Strip accidental markdown bold **...** wrapping inside math delimiters
  if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
    raw = raw.slice(2, -2).trim();
  }

  // Map KaTeX-unsupported LaTeX display environments to supported KaTeX equivalents
  raw = raw
    .replace(/\\begin\{(align|flalign|eqnarray)\*?\}/g, '\\begin{aligned}')
    .replace(/\\end\{(align|flalign|eqnarray)\*?\}/g, '\\end{aligned}')
    .replace(/\\begin\{(gather|multline)\*?\}/g, '\\begin{gathered}')
    .replace(/\\end\{(gather|multline)\*?\}/g, '\\end{gathered}')
    .replace(/\\begin\{equation\*?\}/g, '')
    .replace(/\\end\{equation\*?\}/g, '')
    .replace(/\\label\{[^}]*\}/g, '')
    .replace(/\\nonumber\b/g, '')
    .replace(/\\notag\b/g, '');

  // Escape unescaped bare '$' and '%' inside math mode (prevents '%' from commenting out formulas or '$' parse errors)
  let escaped = '';
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '$' || raw[i] === '%') {
      let backslashes = 0;
      let j = i - 1;
      while (j >= 0 && raw[j] === '\\') {
        backslashes++;
        j--;
      }
      if (backslashes % 2 === 0) {
        escaped += `\\${raw[i]}`;
        continue;
      }
    }
    escaped += raw[i];
  }
  raw = escaped;

  // Normalize common Unicode math glyphs LLMs sometimes emit inside $...$
  raw = raw
    .replace(/\u2212/g, '-') // Unicode minus
    .replace(/×/g, ' \\times ')
    .replace(/÷/g, ' \\div ')
    .replace(/[\u22C5\u00B7]/g, ' \\cdot ')
    .replace(/∗/g, '*')
    .replace(/±/g, ' \\pm ')
    .replace(/∓/g, ' \\mp ')
    .replace(/≤/g, ' \\le ')
    .replace(/≥/g, ' \\ge ')
    .replace(/≠/g, ' \\neq ')
    .replace(/≈/g, ' \\approx ')
    .replace(/≡/g, ' \\equiv ')
    .replace(/∝/g, ' \\propto ')
    .replace(/∞/g, ' \\infty ')
    .replace(/°/g, '^{\\circ}')
    .replace(/¹/g, '^1')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/⁵/g, '^5')
    .replace(/ⁿ/g, '^n')
    .replace(/₀/g, '_0')
    .replace(/₁/g, '_1')
    .replace(/₂/g, '_2')
    .replace(/₃/g, '_3')
    .replace(/ᵢ/g, '_i')
    .replace(/ₙ/g, '_n')
    .replace(/√\s*\(([^()]+)\)/g, '\\sqrt{$1}')
    .replace(/√\s*([a-zA-Z0-9]+)/g, '\\sqrt{$1}')
    .replace(/√/g, '\\sqrt{}')
    .replace(/→/g, ' \\to ')
    .replace(/⇒/g, ' \\Rightarrow ')
    .replace(/⇔/g, ' \\Leftrightarrow ')
    .replace(/∈/g, ' \\in ')
    .replace(/∉/g, ' \\notin ')
    .replace(/⊂/g, ' \\subset ')
    .replace(/⊆/g, ' \\subseteq ')
    .replace(/∪/g, ' \\cup ')
    .replace(/∩/g, ' \\cap ')
    .replace(/∅/g, ' \\emptyset ')
    .replace(/∀/g, ' \\forall ')
    .replace(/∃/g, ' \\exists ')
    .replace(/∴/g, ' \\therefore ')
    .replace(/∵/g, ' \\because ')
    .replace(/∠/g, ' \\angle ')
    .replace(/△/g, ' \\triangle ')
    .replace(/⊥/g, ' \\perp ')
    .replace(/∥/g, ' \\parallel ');

  return raw.trim();
}

/**
 * Attempts minor structural auto-repairs (unmatched \left/\right or braces) when strict KaTeX fails.
 */
function repairLatexForKatex(latex: string): string {
  let fixed = latex;

  // Balance unmatched \left and \right
  const leftCount = (fixed.match(/\\left\b/g) || []).length;
  const rightCount = (fixed.match(/\\right\b/g) || []).length;
  if (leftCount !== rightCount) {
    fixed = fixed.replace(/\\left\s*\./g, '').replace(/\\right\s*\./g, '');
    fixed = fixed.replace(/\\left\s*/g, '').replace(/\\right\s*/g, '');
  }

  // Balance unescaped curly braces
  let depth = 0;
  for (let i = 0; i < fixed.length; i++) {
    if (fixed[i] === '\\') {
      i++;
      continue;
    }
    if (fixed[i] === '{') depth++;
    else if (fixed[i] === '}') depth = Math.max(0, depth - 1);
  }
  if (depth > 0) {
    fixed += '}'.repeat(depth);
  }

  return fixed;
}

export const MathRenderer: React.FC<MathRendererProps> = ({
  math,
  displayMode = false,
  isLight = false,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  const cleanMath = useMemo(() => sanitizeLatexForKatex(math), [math]);

  const html = useMemo(() => {
    if (!cleanMath) return null;

    const baseOptions = {
      displayMode,
      output: 'htmlAndMathml' as const,
      trust: true,
      strict: false,
      macros: KATEX_MACROS,
    };

    try {
      return katex.renderToString(cleanMath, {
        ...baseOptions,
        throwOnError: true,
      });
    } catch {
      const repaired = repairLatexForKatex(cleanMath);
      try {
        return katex.renderToString(repaired, {
          ...baseOptions,
          throwOnError: true,
        });
      } catch {
        try {
          return katex.renderToString(repaired, {
            ...baseOptions,
            throwOnError: false,
            errorColor: isLight ? '#b91c1c' : '#fda4af',
          });
        } catch (err) {
          console.warn('KaTeX render error:', err);
          return null;
        }
      }
    }
  }, [cleanMath, displayMode, isLight]);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void copyTextToClipboard(cleanMath).then((ok) => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    });
  };

  if (!html) {
    return (
      <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-neutral-800 text-amber-300 break-all">
        {cleanMath}
      </code>
    );
  }

  // Display Mode: Centered, clean card with copy button and horizontal scroll (no backdrop-blur for smooth scrolling)
  if (displayMode) {
    return (
      <div
        className={`group relative my-2.5 sm:my-3.5 px-2.5 py-2.5 min-[380px]:px-3.5 min-[380px]:py-3 sm:px-4 sm:py-3.5 min-[1920px]:px-6 min-[1920px]:py-4 rounded-xl sm:rounded-2xl border max-w-full overflow-x-auto custom-scrollbar ${
          isLight
            ? 'bg-slate-50 border-slate-200/90 text-slate-900 shadow-xs'
            : 'bg-[#0b1022] border-white/[0.12] text-white shadow-xs'
        } ${className}`}
      >
        <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 sm:mb-2 border-b border-inherit/15 text-xs min-[1920px]:text-sm select-none">
          <span className={`font-mono text-[10px] sm:text-[11px] min-[1920px]:text-xs uppercase tracking-wider font-semibold ${
            isLight ? 'text-blue-700' : 'text-cyan-400'
          }`}>
            Formula
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className={`sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity px-1.5 py-1 rounded-md text-[10px] sm:text-[11px] flex items-center gap-1 cursor-pointer active:scale-95 ${
              isLight
                ? 'hover:bg-slate-200 text-blue-700'
                : 'hover:bg-white/10 text-neutral-300'
            }`}
            title="Copy LaTeX source code"
            aria-label="Copy LaTeX"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-500" />
                <span className="text-emerald-500 font-semibold">Copied</span>
              </>
            ) : (
              <>
                <Copy className={`w-3 h-3 ${isLight ? 'text-blue-700' : 'text-cyan-400'}`} />
                <span>Copy LaTeX</span>
              </>
            )}
          </button>
        </div>

        <div
          className={`text-center py-0.5 sm:py-1 overflow-x-auto custom-scrollbar max-w-full ${isLight ? 'text-blue-950 font-medium' : ''}`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    );
  }

  // Inline Mode: Rendered seamlessly on text baseline
  return (
    <span
      className={`inline align-baseline px-0.5 font-normal ${
        isLight ? 'text-blue-900 font-medium' : 'text-cyan-100'
      } ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
