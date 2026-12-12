import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { FileCode } from 'lucide-react';
import { CodeBlock } from './CodeBlock';
import { MathRenderer } from './MathRenderer';
import { ThemeMode } from '../types/assistant';
import { copyTextToClipboard } from '../utils/compat';

export interface MessageAttachment {
  name: string;
  mimeType: string;
  data: string; // base64
  previewUrl?: string;
  size?: number;
}

interface ChatMessageProps {
  messageId?: string;
  role: 'user' | 'assistant';
  content: string;
  attachment?: MessageAttachment;
  isLight?: boolean;
  themeMode?: ThemeMode;
  durationMs?: number;
  isBookmarked?: boolean;
  onToggleBookmark?: (id?: string) => void;
  onSpeechStateChange?: (isSpeaking: boolean) => void;
}

const STANDALONE_MATH_ENV_RE =
  /^\\begin\{(equation\*?|align\*?|aligned|gather\*?|gathered|cases|dcases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|array|split|eqnarray\*?|flalign\*?|multline\*?)\}/;

function isEscapedAt(text: string, index: number): boolean {
  let backslashes = 0;
  let i = index - 1;
  while (i >= 0 && text[i] === '\\') {
    backslashes++;
    i--;
  }
  return backslashes % 2 === 1;
}

function isLikelyInlineMath(inner: string, charAfterClose: string): boolean {
  const trimmed = inner.trim();
  if (!trimmed || inner.includes('\n')) return false;

  // Closing '$' immediately followed by a digit (e.g. "$5 and $10") is currency prose
  if (charAfterClose && /\d/.test(charAfterClose)) return false;

  // Single numeric literal explicitly wrapped in $...$ (e.g. $5$, $12$, $3.14$, $-7$)
  if (/^-?\d+(?:,\d{3})*(?:\.\d+)?%?$/.test(trimmed)) return true;

  const hasLatexCmd = trimmed.includes('\\');
  const hasMathRelation = /[=+\-*/^_<>|{}]/.test(trimmed);

  // Reject trailing/leading whitespace inside $...$ unless unambiguous LaTeX/math relation with no prose punctuation
  if ((/^\s/.test(inner) || /\s$/.test(inner)) && !(hasLatexCmd || hasMathRelation)) {
    return false;
  }
  // Reject spans ending in a spaced dangling binary operator (e.g. "$40) + $x$") while keeping ion superscripts ($H^+$)
  if (/(?:\s|^)[+\-*/=]$/.test(trimmed)) {
    return false;
  }

  // Reject currency-followed-by-prose spans like "$15. If $x$", "$10, so $x$", "$40 + tax) equals $x$"
  if (/^\s|\s$/.test(inner) && /^\d/.test(trimmed) && /[a-zA-Z]{2,}/.test(trimmed) && !/\\(?:text|mathrm|mathbf|operatorname)\{/.test(trimmed)) {
    return false;
  }
  if (/^\d+(?:[.,]\d+)?\s+[a-zA-Z]/.test(trimmed) && !hasLatexCmd && !hasMathRelation) {
    return false;
  }
  if (/[.,;:]\s+[a-zA-Z]{2,}/.test(trimmed) && !/\\(?:text|mathrm|mathbf|operatorname)\{/.test(trimmed)) {
    return false;
  }

  const plainWords = trimmed.match(/(?:^|\s)[a-zA-Z]{2,}(?=\s|$|[.,!?])/g);
  if (plainWords && plainWords.length >= 2 && !hasLatexCmd && !/[=+\-*/^_<>|{}()]/.test(trimmed)) {
    return false;
  }

  return true;
}

function findClosingInlineDollar(text: string, openIndex: number): number {
  let j = openIndex + 1;
  while (j < text.length) {
    const ch = text[j];
    if (ch === '\\') {
      j += 2;
      continue;
    }
    if (ch === '\n') {
      return -1;
    }
    if (ch === '$') {
      // Avoid matching opening $$ as closing inline $
      if (text[j + 1] === '$') {
        return -1;
      }
      const inner = text.slice(openIndex + 1, j);
      const afterChar = text[j + 1] || '';
      return isLikelyInlineMath(inner, afterChar) ? j : -1;
    }
    j++;
  }
  return -1;
}

function findClosingParenMath(text: string, openIndex: number): number {
  let j = openIndex + 2;
  while (j < text.length - 1) {
    if (text[j] === '\\') {
      if (text[j + 1] === ')' && !isEscapedAt(text, j)) {
        return j;
      }
      j += 2;
      continue;
    }
    j++;
  }
  return -1;
}

function findClosingEmphasis(text: string, startAfterMarker: number, marker: '**' | '*'): number {
  if (startAfterMarker >= text.length || /\s/.test(text[startAfterMarker])) {
    return -1;
  }

  let j = startAfterMarker;
  while (j < text.length) {
    const ch = text[j];
    if (ch === '\\') {
      // Skip \( ... \) math spans intact inside bold/italic
      if (text[j + 1] === '(') {
        const parenEnd = findClosingParenMath(text, j);
        if (parenEnd !== -1) {
          j = parenEnd + 2;
          continue;
        }
      }
      j += 2;
      continue;
    }

    if (ch === '`') {
      const codeEnd = text.indexOf('`', j + 1);
      if (codeEnd !== -1) {
        j = codeEnd + 1;
        continue;
      }
    }

    if (ch === '$') {
      const dollarEnd = findClosingInlineDollar(text, j);
      if (dollarEnd !== -1) {
        j = dollarEnd + 1;
        continue;
      }
    }

    if (marker === '**') {
      if (text.startsWith('**', j) && j > startAfterMarker && !/\s/.test(text[j - 1])) {
        return j;
      }
    } else {
      if (
        ch === '*' &&
        text[j + 1] !== '*' &&
        j > startAfterMarker &&
        !/\s/.test(text[j - 1])
      ) {
        return j;
      }
    }
    j++;
  }
  return -1;
}

type ContentBlock =
  | { type: 'text'; content: string; startIndex: number }
  | { type: 'code'; language: string; content: string; startIndex: number }
  | { type: 'math'; content: string; startIndex: number };

function extractContentBlocks(text: string): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  let textStart = 0;
  let i = 0;

  const flushText = (endIndex: number) => {
    if (endIndex > textStart) {
      blocks.push({
        type: 'text',
        content: text.slice(textStart, endIndex),
        startIndex: textStart,
      });
    }
  };

  while (i < text.length) {
    // 1. Fenced code block ```lang\n...```
    if (text.startsWith('```', i) && !isEscapedAt(text, i)) {
      const firstNewline = text.indexOf('\n', i + 3);
      if (firstNewline !== -1) {
        const closeFence = text.indexOf('```', firstNewline + 1);
        if (closeFence !== -1) {
          flushText(i);
          const lang = text.slice(i + 3, firstNewline).trim() || 'code';
          const code = text.slice(firstNewline + 1, closeFence);
          blocks.push({
            type: 'code',
            language: lang,
            content: code.replace(/\n$/, ''),
            startIndex: i,
          });
          i = closeFence + 3;
          if (text[i] === '\r') i++;
          if (text[i] === '\n') i++;
          textStart = i;
          continue;
        }
      }
    }

    // 2. Display math $$...$$
    if (text.startsWith('$$', i) && !isEscapedAt(text, i)) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < text.length - 1) {
        if (text.startsWith('$$', search) && !isEscapedAt(text, search)) {
          closeIdx = search;
          break;
        }
        search++;
      }
      if (closeIdx !== -1) {
        flushText(i);
        blocks.push({
          type: 'math',
          content: text.slice(i + 2, closeIdx),
          startIndex: i,
        });
        i = closeIdx + 2;
        textStart = i;
        continue;
      }
    }

    // 3. Display bracket math \[...\]
    if (text.startsWith('\\[', i) && !isEscapedAt(text, i)) {
      let search = i + 2;
      let closeIdx = -1;
      while (search < text.length - 1) {
        if (text.startsWith('\\]', search) && !isEscapedAt(text, search)) {
          closeIdx = search;
          break;
        }
        search++;
      }
      if (closeIdx !== -1) {
        flushText(i);
        blocks.push({
          type: 'math',
          content: text.slice(i + 2, closeIdx),
          startIndex: i,
        });
        i = closeIdx + 2;
        textStart = i;
        continue;
      }
    }

    // 4. Unwrapped standalone \begin{...}...\end{...} math environments (supports nesting)
    if (text.startsWith('\\begin{', i) && !isEscapedAt(text, i)) {
      const envMatch = text.slice(i, i + 64).match(STANDALONE_MATH_ENV_RE);
      if (envMatch) {
        const envName = envMatch[1];
        const beginTag = `\\begin{${envName}}`;
        const endTag = `\\end{${envName}}`;
        let depth = 1;
        let scan = i + beginTag.length;
        let closeIdx = -1;

        while (scan < text.length) {
          const nextBegin = text.indexOf(beginTag, scan);
          const nextEnd = text.indexOf(endTag, scan);
          if (nextEnd === -1) break;
          if (nextBegin !== -1 && nextBegin < nextEnd) {
            depth++;
            scan = nextBegin + beginTag.length;
          } else {
            depth--;
            if (depth === 0) {
              closeIdx = nextEnd;
              break;
            }
            scan = nextEnd + endTag.length;
          }
        }

        if (closeIdx !== -1) {
          flushText(i);
          blocks.push({
            type: 'math',
            content: text.slice(i, closeIdx + endTag.length),
            startIndex: i,
          });
          i = closeIdx + endTag.length;
          textStart = i;
          continue;
        }
      }
    }

    i++;
  }

  flushText(text.length);
  return blocks;
}

// Clean markdown & LaTeX syntax so speech synthesis sounds natural and conversational
function cleanMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/g, ' [Code block omitted for audio] ')
    .replace(/\$\$([\s\S]*?)\$\$/g, ' equation: $1 ')
    .replace(/\\\[([\s\S]*?)\\\]/g, ' equation: $1 ')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, ' $1 over $2 ')
    .replace(/\\sqrt\{([^}]+)\}/g, ' square root of $1 ')
    .replace(/\\pm/g, ' plus or minus ')
    .replace(/\\times/g, ' times ')
    .replace(/\\cdot/g, ' times ')
    .replace(/\\pi/g, ' pi ')
    .replace(/\\infty/g, ' infinity ')
    .replace(/\\sum/g, ' sum ')
    .replace(/\\int/g, ' integral ')
    .replace(/\^2/g, ' squared ')
    .replace(/\^3/g, ' cubed ')
    .replace(/\^([0-9a-zA-Z]+)/g, ' to the power of $1 ')
    .replace(/\\\(([\s\S]*?)\\\)/g, ' $1 ')
    .replace(/\\\$/g, '$')
    .replace(/\$([^$\n]+?)\$/g, (full, inner) => (isLikelyInlineMath(inner, '') ? ` ${inner} ` : full))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#+\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*>\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .trim();
}

export const ChatMessage: React.FC<ChatMessageProps> = React.memo(({
  messageId,
  role,
  content,
  attachment,
  isLight = false,
  durationMs,
  isBookmarked = false,
  onToggleBookmark,
  onSpeechStateChange,
}) => {
  const [copied, setCopied] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [speechError, setSpeechError] = useState<boolean>(false);

  // Stop speech synthesis on component unmount
  useEffect(() => {
    return () => {
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {}
    };
  }, []);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void copyTextToClipboard(content).then((ok) => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    });
  };

  const handleToggleSpeech = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      setSpeechError(true);
      setTimeout(() => setSpeechError(false), 2500);
      return;
    }

    try {
      if (isSpeaking) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
        onSpeechStateChange?.(false);
        return;
      }

      window.speechSynthesis.cancel();

      const spokenText = cleanMarkdownForSpeech(content);
      if (!spokenText) return;

      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      const voices = typeof window.speechSynthesis.getVoices === 'function'
        ? window.speechSynthesis.getVoices() || []
        : [];
      const preferredVoice =
        voices.find(
          (v) =>
            v.lang.startsWith('en') &&
            (v.name.includes('Natural') ||
              v.name.includes('Google') ||
              v.name.includes('Samantha') ||
              v.name.includes('Karen') ||
              v.name.includes('Premium'))
        ) ||
        voices.find((v) => v.lang.startsWith('en')) ||
        voices[0];

      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }

      utterance.onstart = () => {
        setIsSpeaking(true);
        onSpeechStateChange?.(true);
      };

      utterance.onend = () => {
        setIsSpeaking(false);
        onSpeechStateChange?.(false);
      };

      utterance.onerror = () => {
        setIsSpeaking(false);
        onSpeechStateChange?.(false);
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
      onSpeechStateChange?.(false);
      setSpeechError(true);
      setTimeout(() => setSpeechError(false), 2500);
    }
  };

  const isUser = role === 'user';
  // User message bubble always uses a dark background even in light theme
  const mathIsLight = isUser ? false : isLight;

  // Scanner-based inline parser: handles escapes (\$), `code`, $...$, \(...\), and recursive **bold** / *italic*
  const parseInline = (text: string, keyPrefix = 'in'): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [];
    let buffer = '';
    let i = 0;

    const flushBuffer = () => {
      if (buffer) {
        nodes.push(buffer);
        buffer = '';
      }
    };

    while (i < text.length) {
      const ch = text[i];

      // Backslash sequences: \(...\) inline math or escaped punctuation (\$ \* \` \\)
      if (ch === '\\' && i + 1 < text.length) {
        const next = text[i + 1];
        if (next === '(') {
          const closeIdx = findClosingParenMath(text, i);
          if (closeIdx !== -1) {
            flushBuffer();
            const mathExpr = text.slice(i + 2, closeIdx).trim();
            nodes.push(
              <MathRenderer
                key={`${keyPrefix}-mi-${i}`}
                math={mathExpr}
                displayMode={false}
                isLight={mathIsLight}
              />
            );
            i = closeIdx + 2;
            continue;
          }
        }
        if (next === '$' || next === '*' || next === '_' || next === '`' || next === '\\') {
          buffer += next;
          i += 2;
          continue;
        }
      }

      // Inline code `...` (takes precedence over math inside backticks)
      if (ch === '`') {
        const closeIdx = text.indexOf('`', i + 1);
        if (closeIdx !== -1) {
          flushBuffer();
          nodes.push(
            <code
              key={`${keyPrefix}-code-${i}`}
              className={`px-1.5 py-0.5 rounded-md font-mono text-[13px] sm:text-[13.5px] border break-all ${
                mathIsLight
                  ? 'bg-slate-100 text-indigo-700 border-slate-200/80 font-semibold'
                  : 'bg-neutral-900/90 text-cyan-300 border-neutral-800'
              }`}
            >
              {text.slice(i + 1, closeIdx)}
            </code>
          );
          i = closeIdx + 1;
          continue;
        }
      }

      // Inline math $...$
      if (ch === '$' && text[i + 1] !== '$') {
        const closeIdx = findClosingInlineDollar(text, i);
        if (closeIdx !== -1) {
          flushBuffer();
          const mathExpr = text.slice(i + 1, closeIdx).trim();
          nodes.push(
            <MathRenderer
              key={`${keyPrefix}-ms-${i}`}
              math={mathExpr}
              displayMode={false}
              isLight={mathIsLight}
            />
          );
          i = closeIdx + 1;
          continue;
        }
        // Unmatched or currency '$'
        buffer += '$';
        i++;
        continue;
      }

      // Bold **...** (recursively parses inner math/code/italics)
      if (ch === '*' && text[i + 1] === '*') {
        const closeIdx = findClosingEmphasis(text, i + 2, '**');
        if (closeIdx !== -1) {
          flushBuffer();
          const inner = text.slice(i + 2, closeIdx);
          nodes.push(
            <strong
              key={`${keyPrefix}-b-${i}`}
              className={`font-bold ${mathIsLight ? 'text-slate-950' : 'text-white'}`}
            >
              {parseInline(inner, `${keyPrefix}-b-${i}`)}
            </strong>
          );
          i = closeIdx + 2;
          continue;
        }
      }

      // Italic *...* (recursively parses inner math/code; ignores spaced multiplication like 2 * 3)
      if (ch === '*' && text[i + 1] !== '*') {
        const closeIdx = findClosingEmphasis(text, i + 1, '*');
        if (closeIdx !== -1) {
          flushBuffer();
          const inner = text.slice(i + 1, closeIdx);
          nodes.push(
            <em key={`${keyPrefix}-em-${i}`} className="italic text-inherit">
              {parseInline(inner, `${keyPrefix}-em-${i}`)}
            </em>
          );
          i = closeIdx + 1;
          continue;
        }
      }

      // Markdown link [label](https://...)
      if (ch === '[') {
        const linkMatch = text.slice(i).match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
        if (linkMatch) {
          flushBuffer();
          nodes.push(
            <a
              key={`${keyPrefix}-a-${i}`}
              href={linkMatch[2]}
              target="_blank"
              rel="noopener noreferrer"
              className={`underline underline-offset-2 decoration-1 transition-opacity hover:opacity-80 ${
                mathIsLight ? 'text-blue-700' : 'text-cyan-300'
              }`}
            >
              {parseInline(linkMatch[1], `${keyPrefix}-a-${i}`)}
            </a>
          );
          i += linkMatch[0].length;
          continue;
        }
      }

      buffer += ch;
      i++;
    }

    flushBuffer();
    return nodes;
  };

  // Parse lines for headers, lists, blockquotes, Markdown tables, and inline formatting
  const renderTextWithFormatting = (textBlock: string, baseKey: number) => {
    const lines = textBlock.split('\n');
    const elements: React.ReactNode[] = [];
    let idx = 0;

    while (idx < lines.length) {
      const line = lines[idx];
      const trimmed = line.trim();

      // Markdown Table detection: header row + separator row (|---|---|)
      if (
        trimmed.startsWith('|') &&
        trimmed.endsWith('|') &&
        idx + 1 < lines.length &&
        /^\|[\s:|-]+\|$/.test(lines[idx + 1].trim())
      ) {
        const parseCells = (rowStr: string) =>
          rowStr
            .trim()
            .slice(1, -1)
            .split('|')
            .map((cell) => cell.trim());

        const headers = parseCells(trimmed);
        const tableRows: string[][] = [];
        let tIdx = idx + 2;
        while (tIdx < lines.length) {
          const rowTrimmed = lines[tIdx].trim();
          if (rowTrimmed.startsWith('|') && rowTrimmed.endsWith('|')) {
            tableRows.push(parseCells(rowTrimmed));
            tIdx++;
          } else {
            break;
          }
        }

        elements.push(
          <div
            key={`tbl-${idx}`}
            className={`my-3 overflow-x-auto custom-scrollbar rounded-xl border ${
              mathIsLight ? 'border-slate-200 bg-slate-50/60' : 'border-white/12 bg-[#0b1022]'
            }`}
          >
            <table className="w-full text-left border-collapse text-sm sm:text-[15px]">
              <thead>
                <tr className={mathIsLight ? 'bg-slate-100 text-slate-900' : 'bg-white/[0.06] text-cyan-200'}>
                  {headers.map((h, cIdx) => (
                    <th
                      key={cIdx}
                      className={`px-3.5 py-2.5 font-semibold border-b ${
                        mathIsLight ? 'border-slate-200' : 'border-white/10'
                      }`}
                    >
                      {parseInline(h, `th-${idx}-${cIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={`border-b last:border-b-0 ${
                      mathIsLight ? 'border-slate-200/70' : 'border-white/[0.06]'
                    }`}
                  >
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3.5 py-2 align-top">
                        {parseInline(cell, `td-${idx}-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

        idx = tIdx;
        continue;
      }

      // Header ####
      if (trimmed.startsWith('#### ')) {
        elements.push(
          <h5
            key={idx}
            className={`font-semibold text-[15.5px] sm:text-base mt-3.5 mb-1 tracking-tight ${
              mathIsLight ? 'text-blue-800' : 'text-cyan-300'
            }`}
          >
            {parseInline(trimmed.substring(5), `h4-${idx}`)}
          </h5>
        );
        idx++;
        continue;
      }

      // Header ###
      if (trimmed.startsWith('### ')) {
        elements.push(
          <h4
            key={idx}
            className={`font-semibold text-base sm:text-[17px] mt-4 mb-1.5 tracking-tight ${
              mathIsLight ? 'text-blue-800' : 'text-cyan-300'
            }`}
          >
            {parseInline(trimmed.substring(4), `h3-${idx}`)}
          </h4>
        );
        idx++;
        continue;
      }

      // Header ##
      if (trimmed.startsWith('## ')) {
        elements.push(
          <h3
            key={idx}
            className={`font-bold text-lg sm:text-[19px] mt-5 mb-2 tracking-tight ${
              mathIsLight ? 'text-slate-900' : 'text-cyan-200'
            }`}
          >
            {parseInline(trimmed.substring(3), `h2-${idx}`)}
          </h3>
        );
        idx++;
        continue;
      }

      // Header #
      if (trimmed.startsWith('# ')) {
        elements.push(
          <h2
            key={idx}
            className={`font-extrabold text-xl sm:text-[22px] mt-5 mb-2.5 tracking-tight ${
              mathIsLight ? 'text-slate-950' : 'text-white'
            }`}
          >
            {parseInline(trimmed.substring(2), `h1-${idx}`)}
          </h2>
        );
        idx++;
        continue;
      }

      // Blockquote >
      if (trimmed.startsWith('> ')) {
        elements.push(
          <blockquote
            key={idx}
            className={`px-3.5 py-2 my-1.5 rounded-xl border italic ${
              mathIsLight
                ? 'bg-slate-50 border-slate-200 text-slate-700'
                : 'bg-white/[0.04] border-white/10 text-slate-200'
            }`}
          >
            {parseInline(trimmed.substring(2), `bq-${idx}`)}
          </blockquote>
        );
        idx++;
        continue;
      }

      // Divider --- or ***
      if (trimmed === '---' || trimmed === '***') {
        elements.push(
          <hr
            key={idx}
            className={`my-4 border-0 h-[1px] ${
              mathIsLight ? 'bg-slate-200' : 'bg-neutral-800'
            }`}
          />
        );
        idx++;
        continue;
      }

      // Bullet point - or * or +
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('+ ')) {
        elements.push(
          <div key={idx} className="flex items-start gap-2 sm:gap-2.5 pl-1 sm:pl-2">
            <span
              className={`mt-2 text-[10px] shrink-0 ${
                mathIsLight ? 'text-blue-700' : 'text-cyan-400'
              }`}
            >
              •
            </span>
            <span className="flex-1 min-w-0 break-words">{parseInline(trimmed.substring(2), `li-${idx}`)}</span>
          </div>
        );
        idx++;
        continue;
      }

      // Numbered list 1. 2.
      const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
      if (numMatch) {
        elements.push(
          <div key={idx} className="flex items-start gap-2 sm:gap-2.5 pl-1 sm:pl-2">
            <span
              className={`text-sm min-[1920px]:text-base font-mono tabular-nums font-bold shrink-0 mt-0.5 ${
                mathIsLight ? 'text-blue-700' : 'text-cyan-400'
              }`}
            >
              {numMatch[1]}.
            </span>
            <span className="flex-1 min-w-0 break-words">{parseInline(numMatch[2], `ol-${idx}`)}</span>
          </div>
        );
        idx++;
        continue;
      }

      // Empty line
      if (!trimmed) {
        elements.push(<div key={idx} className="h-2" />);
        idx++;
        continue;
      }

      // Normal paragraph
      elements.push(
        <p key={idx} className="text-inherit">
          {parseInline(line, `p-${idx}`)}
        </p>
      );
      idx++;
    }

    return (
      <div key={`block-${baseKey}`} className="space-y-2.5 leading-[1.68]">
        {elements}
      </div>
    );
  };

  const renderFormattedContent = (text: string) => {
    const blocks = extractContentBlocks(text);
    return blocks.map((block) => {
      if (block.type === 'code') {
        return (
          <CodeBlock
            key={`code-${block.startIndex}`}
            code={block.content}
            language={block.language}
            isLight={isLight}
          />
        );
      }
      if (block.type === 'math') {
        return (
          <MathRenderer
            key={`math-block-${block.startIndex}`}
            math={block.content}
            displayMode={true}
            isLight={mathIsLight}
          />
        );
      }
      return renderTextWithFormatting(block.content, block.startIndex);
    });
  };

  const renderedContent = useMemo(
    () => renderFormattedContent(content),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content, isLight, isUser]
  );

  const handleBookmarkClick = useCallback(() => {
    onToggleBookmark?.(messageId);
  }, [onToggleBookmark, messageId]);

  return (
    <div
      className={`chat-message-card flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}
    >
      <div
        className={`relative max-w-full min-[380px]:max-w-[96%] sm:max-w-[92%] md:max-w-[90%] lg:max-w-[88%] 2xl:max-w-[85%] rounded-2xl px-3.5 py-3 min-[380px]:px-4.5 min-[380px]:py-3.5 sm:px-5 sm:py-4 min-[1920px]:px-7 min-[1920px]:py-5 text-[14.5px] min-[380px]:text-[15.5px] sm:text-base min-[1920px]:text-[18.5px] min-[2560px]:text-[21px] leading-[1.66] shadow-sm min-w-0 ${
          isUser
            ? isLight
              ? 'bg-slate-900 text-white rounded-br-sm border border-slate-800 shadow-slate-900/10'
              : 'bg-[#0f2c42] text-cyan-50 border border-cyan-400/30 rounded-br-sm shadow-black/25'
            : isLight
            ? 'bg-white text-slate-800 border border-slate-200/90 shadow-slate-200/50 rounded-bl-sm'
            : 'bg-[#10162b] text-slate-100 border border-white/[0.12] rounded-bl-sm shadow-black/35'
        }`}
      >
        {/* User Attachment Display */}
        {attachment && (
          <div className="mb-3">
            {attachment.mimeType.startsWith('image/') && attachment.previewUrl ? (
              <div className="overflow-hidden rounded-xl border border-inherit/30 shadow-sm max-w-full min-[380px]:max-w-xs sm:max-w-sm min-[1920px]:max-w-md">
                <img
                  src={attachment.previewUrl}
                  alt={attachment.name || 'Attachment'}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-56 sm:max-h-72 min-[1920px]:max-h-96 object-contain bg-black/30"
                />
                <div className="px-3 py-1.5 text-xs bg-black/70 text-neutral-200 flex items-center justify-between">
                  <span className="truncate max-w-[160px] sm:max-w-[220px] font-mono">{attachment.name}</span>
                  {attachment.size ? (
                    <span className="text-[11px] tabular-nums opacity-80">{Math.round(attachment.size / 1024)} KB</span>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className={`px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl flex items-center gap-2.5 border max-w-full min-[380px]:max-w-xs sm:max-w-sm ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-white/10 border-white/20 text-white'
              }`}>
                <FileCode className={`w-4 h-4 shrink-0 ${isLight ? 'text-blue-700' : 'text-cyan-400'}`} />
                <div className="flex-1 min-w-0">
                  <div className="text-xs sm:text-sm font-semibold truncate">{attachment.name}</div>
                  <div className={`text-[11px] tabular-nums ${isLight ? 'text-slate-500' : 'text-neutral-400'}`}>
                    {attachment.mimeType} {attachment.size ? `• ${Math.round(attachment.size / 1024)} KB` : ''}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Assistant Header & Actions */}
        {!isUser && (
          <div className="flex items-center justify-between gap-2 flex-wrap pb-2 sm:pb-2.5 mb-2 sm:mb-2.5 border-b border-inherit/20 text-xs min-[1920px]:text-sm text-neutral-400">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`font-semibold tracking-wider uppercase text-[11px] sm:text-xs min-[1920px]:text-sm ${
                isLight ? 'text-blue-900' : 'text-cyan-400'
              }`}>
                Crimson
              </span>
              {durationMs ? (
                <span className={`text-[11px] min-[1920px]:text-xs font-mono tabular-nums opacity-80 ${
                  isLight ? 'text-slate-500' : 'text-neutral-400'
                }`}>
                  · {(durationMs / 1000).toFixed(1)}s
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
              {/* Read Aloud Button */}
              <button
                type="button"
                onClick={handleToggleSpeech}
                className={`px-2 py-1 sm:px-2.5 sm:py-1 min-[1920px]:px-3.5 min-[1920px]:py-1.5 rounded-lg text-[11px] sm:text-xs min-[1920px]:text-sm font-medium transition-colors cursor-pointer active:scale-95 whitespace-nowrap ${
                  isSpeaking
                    ? isLight
                      ? 'bg-blue-900 text-white shadow-xs'
                      : 'bg-cyan-500 text-slate-950 font-semibold'
                    : isLight
                    ? 'hover:bg-slate-100 text-slate-700 border border-slate-200/80 bg-white'
                    : 'hover:bg-neutral-800 text-neutral-300 border border-neutral-800 bg-neutral-900/70'
                }`}
                title={isSpeaking ? 'Stop speaking' : 'Read aloud with natural voice'}
              >
                {speechError ? 'No Audio' : isSpeaking ? 'Stop' : 'Listen'}
              </button>

              {/* Bookmark Save Button */}
              {onToggleBookmark && (
                <button
                  type="button"
                  onClick={handleBookmarkClick}
                  className={`px-2 py-1 sm:px-2.5 sm:py-1 min-[1920px]:px-3.5 min-[1920px]:py-1.5 rounded-lg text-[11px] sm:text-xs min-[1920px]:text-sm font-medium transition-colors cursor-pointer active:scale-95 whitespace-nowrap ${
                    isBookmarked
                      ? isLight
                        ? 'bg-blue-900/15 text-blue-950 border border-blue-900/40 font-semibold'
                        : 'bg-amber-400/20 text-amber-300 border border-amber-400/40 font-semibold'
                      : isLight
                      ? 'hover:bg-slate-100 text-slate-700 border border-slate-200/80 bg-white'
                      : 'hover:bg-neutral-800 text-neutral-300 border border-neutral-800 bg-neutral-900/70'
                  }`}
                  title={isBookmarked ? 'Saved to bookmarks' : 'Save to bookmarks'}
                >
                  {isBookmarked ? 'Saved' : 'Save'}
                </button>
              )}

              {/* Copy Message Button */}
              <button
                type="button"
                onClick={handleCopy}
                className={`px-2 py-1 sm:px-2.5 sm:py-1 min-[1920px]:px-3.5 min-[1920px]:py-1.5 rounded-lg text-[11px] sm:text-xs min-[1920px]:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  copied
                    ? 'text-emerald-500 font-semibold'
                    : isLight
                    ? 'hover:bg-slate-100 text-slate-700 border border-slate-200/80 bg-white'
                    : 'hover:bg-neutral-800 text-neutral-300 border border-neutral-800 bg-neutral-900/70'
                }`}
                title="Copy message text"
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {/* Content */}
        <div className="break-words space-y-2 min-w-0">
          {renderedContent}
        </div>

        {/* Assistant Response Metrics Footer (Clean unboxed metadata) */}
        {!isUser && content.trim() && (
          <div className={`mt-3 pt-2 border-t flex items-center justify-between text-[11px] min-[1920px]:text-xs font-mono tabular-nums tracking-tight select-none opacity-70 ${
            isLight ? 'border-slate-200 text-slate-600' : 'border-white/10 text-neutral-400'
          }`}>
            <div className="flex items-center gap-2">
              <span>{content.trim().split(/\s+/).length} words</span>
              <span aria-hidden="true">·</span>
              <span>~{Math.max(1, Math.ceil(content.trim().split(/\s+/).length / 200))}m read</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
