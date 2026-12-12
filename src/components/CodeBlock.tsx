import React, { useState, useMemo } from 'react';
import { Copy, Check, Terminal } from 'lucide-react';
import { copyTextToClipboard } from '../utils/compat';

interface CodeBlockProps {
  code: string;
  language?: string;
  isLight?: boolean;
}

// Token types for syntax highlighting
type TokenType = 'keyword' | 'string' | 'number' | 'comment' | 'function' | 'operator' | 'punctuation' | 'type' | 'boolean' | 'plain';

interface Token {
  type: TokenType;
  text: string;
}

// Comprehensive tokenizer for JS/TS, Python, HTML/CSS, SQL, Bash, and JSON
function tokenize(code: string, lang: string): Token[] {
  const language = lang.toLowerCase().trim();
  const tokens: Token[] = [];

  // Keywords set based on language
  const jsKeywords = new Set([
    'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do',
    'switch', 'case', 'break', 'continue', 'default', 'import', 'export', 'from', 'as',
    'class', 'extends', 'super', 'this', 'new', 'try', 'catch', 'finally', 'throw',
    'async', 'await', 'yield', 'typeof', 'instanceof', 'void', 'delete', 'in', 'of',
  ]);

  const pythonKeywords = new Set([
    'def', 'return', 'if', 'elif', 'else', 'for', 'while', 'break', 'continue',
    'import', 'from', 'as', 'class', 'try', 'except', 'finally', 'raise', 'with',
    'pass', 'lambda', 'yield', 'global', 'nonlocal', 'assert', 'async', 'await',
    'and', 'or', 'not', 'is', 'in',
  ]);

  const sqlKeywords = new Set([
    'select', 'from', 'where', 'insert', 'into', 'update', 'delete', 'create', 'table',
    'drop', 'alter', 'join', 'inner', 'left', 'right', 'outer', 'on', 'group', 'by',
    'order', 'having', 'limit', 'offset', 'as', 'distinct', 'union', 'all', 'values',
    'set', 'null', 'primary', 'key', 'foreign', 'references',
  ]);

  const types = new Set([
    'string', 'number', 'boolean', 'any', 'void', 'never', 'unknown', 'object', 'symbol',
    'Array', 'Record', 'Promise', 'Map', 'Set', 'int', 'float', 'str', 'bool', 'dict', 'list',
    'tuple', 'React', 'FC', 'HTMLDivElement', 'Response', 'Request',
  ]);

  const booleans = new Set(['true', 'false', 'null', 'undefined', 'None', 'True', 'False', 'NULL']);

  const isJs = language === 'js' || language === 'javascript' || language === 'ts' || language === 'typescript' || language === 'tsx' || language === 'jsx';
  const isPython = language === 'python' || language === 'py';
  const isSql = language === 'sql';

  // Tokenization Regex: matches comments, strings, numbers, identifiers, operators, punctuation
  const tokenRegex = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|(\b[a-zA-Z_$][a-zA-Z0-9_$]*\b)|([=><!~?:&|+\-*/%^]+)|([{}[\]();,.])|(\s+)/g;

  let match: RegExpExecArray | null;
  let lastIndex = 0;

  while ((match = tokenRegex.exec(code)) !== null) {
    // If any skipped text
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', text: code.slice(lastIndex, match.index) });
    }

    const [full, comment, stringVal, numberVal, ident, operator, punct, whitespace] = match;

    if (whitespace) {
      tokens.push({ type: 'plain', text: whitespace });
    } else if (comment) {
      tokens.push({ type: 'comment', text: comment });
    } else if (stringVal) {
      tokens.push({ type: 'string', text: stringVal });
    } else if (numberVal) {
      tokens.push({ type: 'number', text: numberVal });
    } else if (ident) {
      const lower = ident.toLowerCase();
      if ((isJs && jsKeywords.has(ident)) || (isPython && pythonKeywords.has(ident)) || (isSql && sqlKeywords.has(lower)) || jsKeywords.has(ident)) {
        tokens.push({ type: 'keyword', text: ident });
      } else if (booleans.has(ident)) {
        tokens.push({ type: 'boolean', text: ident });
      } else if (types.has(ident)) {
        tokens.push({ type: 'type', text: ident });
      } else {
        // Peek next non-whitespace for function call
        const rest = code.slice(tokenRegex.lastIndex);
        const isFunc = /^\s*\(/.test(rest);
        if (isFunc) {
          tokens.push({ type: 'function', text: ident });
        } else {
          tokens.push({ type: 'plain', text: ident });
        }
      }
    } else if (operator) {
      tokens.push({ type: 'operator', text: operator });
    } else if (punct) {
      tokens.push({ type: 'punctuation', text: punct });
    } else {
      tokens.push({ type: 'plain', text: full });
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', text: code.slice(lastIndex) });
  }

  return tokens;
}

export const CodeBlock: React.FC<CodeBlockProps> = React.memo(({ code, language = 'text', isLight = false }) => {
  const [copied, setCopied] = useState(false);

  const cleanLang = (language || 'code').replace(/^lang-/, '').toLowerCase();

  const handleCopy = () => {
    void copyTextToClipboard(code).then((ok) => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    });
  };

  const tokens = useMemo(() => tokenize(code, cleanLang), [code, cleanLang]);

  // Color classes for light and dark themes
  const getTokenClass = (type: TokenType): string => {
    if (isLight) {
      switch (type) {
        case 'keyword':
          return 'text-indigo-600 font-semibold';
        case 'string':
          return 'text-emerald-700';
        case 'number':
          return 'text-amber-600 font-medium';
        case 'boolean':
          return 'text-purple-600 font-semibold';
        case 'comment':
          return 'text-slate-400 italic';
        case 'function':
          return 'text-blue-600 font-medium';
        case 'type':
          return 'text-teal-600 font-medium';
        case 'operator':
          return 'text-rose-600';
        case 'punctuation':
          return 'text-slate-500';
        default:
          return 'text-slate-800';
      }
    } else {
      // Celestial / Dark Theme
      switch (type) {
        case 'keyword':
          return 'text-cyan-400 font-semibold';
        case 'string':
          return 'text-emerald-300';
        case 'number':
          return 'text-amber-300';
        case 'boolean':
          return 'text-purple-400 font-semibold';
        case 'comment':
          return 'text-neutral-500 italic';
        case 'function':
          return 'text-blue-300';
        case 'type':
          return 'text-teal-300';
        case 'operator':
          return 'text-rose-400';
        case 'punctuation':
          return 'text-neutral-400';
        default:
          return 'text-neutral-200';
      }
    }
  };

  return (
    <div
      className={`my-3.5 rounded-2xl overflow-hidden border text-sm shadow-sm ${
        isLight
          ? 'bg-slate-50 border-slate-200 shadow-slate-200/50'
          : 'bg-[#0a0d14] border-neutral-800/90 shadow-black/50'
      }`}
    >
      {/* Code Header Bar */}
      <div
        className={`flex items-center justify-between px-4 py-2.5 border-b select-none ${
          isLight
            ? 'bg-white border-slate-200 text-slate-600'
            : 'bg-neutral-900/95 border-neutral-800 text-neutral-400'
        }`}
      >
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-cyan-500 shrink-0" />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider">
            {cleanLang}
          </span>
        </div>

        {/* Copy Button */}
        <button
          onClick={handleCopy}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors active:scale-95 cursor-pointer ${
            copied
              ? isLight
                ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                : 'bg-emerald-950/40 text-emerald-400 border border-emerald-800/60'
              : isLight
              ? 'hover:bg-slate-100 hover:text-slate-900'
              : 'hover:bg-neutral-800 hover:text-white'
          }`}
          title="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-500" />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Code Body with Syntax Tokens */}
      <pre className="p-3 sm:p-4 overflow-x-auto scroll-touch font-mono text-[12.5px] sm:text-[13.5px] leading-[1.6] scrollbar-thin scrollbar-thumb-neutral-700 max-w-full">
        <code>
          {tokens.map((token, index) => (
            <span key={index} className={getTokenClass(token.type)}>
              {token.text}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
});
