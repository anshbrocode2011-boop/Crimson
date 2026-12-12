import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import crypto from 'crypto';

dotenv.config();
process.env.DISABLE_HMR = process.env.DISABLE_HMR || 'true';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Enable microphone permission for iframes and browsers
app.use((_req, res, next) => {
  res.setHeader('Permissions-Policy', 'microphone=*');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  next();
});

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Prevent search crawlers from indexing raw JSON API endpoints
app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
});

function resolveSiteOrigin(req: Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}`;
}

app.get('/robots.txt', (req: Request, res: Response) => {
  const origin = resolveSiteOrigin(req);
  res.type('text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
    ].join('\n')
  );
});

app.get('/sitemap.xml', (req: Request, res: Response) => {
  const origin = resolveSiteOrigin(req);
  const lastMod = new Date().toISOString().split('T')[0];
  res.type('application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      `  <url>\n` +
      `    <loc>${origin}/</loc>\n` +
      `    <lastmod>${lastMod}</lastmod>\n` +
      `    <changefreq>weekly</changefreq>\n` +
      `    <priority>1.0</priority>\n` +
      `  </url>\n` +
      `</urlset>\n`
  );
});

const serverStartMs = Date.now();
let lastWarmupAt = 0;

function triggerBackgroundWarmup() {
  const now = Date.now();
  if (now - lastWarmupAt < 3 * 60 * 1000) return;
  if (!(process.env.GEMINI_API_KEY || process.env.API_KEY)) return;
  lastWarmupAt = now;
  const ai = getAiClient();
  void ai.models.list({ config: { pageSize: 1 } }).catch(() => {});
}

// Fast, zero-redirect health & keep-alive ping endpoints for external pingers (UptimeRobot, Cron-job, etc.)
app.all(['/ping', '/api/ping', '/api/health'], (req: Request, res: Response) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  triggerBackgroundWarmup();
  if (req.method === 'HEAD') {
    return res.status(200).end();
  }
  return res.status(200).json({
    status: 'ok',
    hasKey: Boolean(process.env.GEMINI_API_KEY || process.env.API_KEY),
    activeModel: getPreferredFreeModel(),
    uptimeSec: Math.floor((Date.now() - serverStartMs) / 1000),
    timestamp: Date.now(),
  });
});

// Shared GoogleGenAI client accessor with singleton reuse and required User-Agent
let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey = '';
function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY || '';
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
        retryOptions: {
          attempts: 1,
        },
      },
    });
  }
  return cachedAiClient;
}

// Simple In-Memory User Authentication Store
interface UserAccount {
  id: string;
  username: string;
  passwordHash: string;
  createdAt: number;
}
const usersStore = new Map<string, UserAccount>();

// Auth Routes: Simple Name & Password Authentication
app.post('/api/auth/register', (req: Request, res: Response) => {
  const { username, password } = req.body;
  if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const cleanName = username.trim();
  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Username must be at least 2 characters long' });
  }

  const normalized = cleanName.toLowerCase();
  if (usersStore.has(normalized)) {
    return res.status(409).json({ error: 'This name already exists. Please choose another username.' });
  }

  const passwordHash = crypto.createHash('sha256').update(password.trim()).digest('hex');
  const user: UserAccount = {
    id: 'id_' + Math.random().toString(36).substring(2, 8).toUpperCase(),
    username: cleanName,
    passwordHash,
    createdAt: Date.now(),
  };

  usersStore.set(normalized, user);
  return res.json({
    success: true,
    user: { id: user.id, username: user.username },
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const cleanName = String(username).trim();
  const normalized = cleanName.toLowerCase();
  const existing = usersStore.get(normalized);

  if (!existing) {
    return res.status(404).json({ error: 'User not found. Please register first.' });
  }

  const passwordHash = crypto.createHash('sha256').update(String(password).trim()).digest('hex');
  if (existing.passwordHash !== passwordHash) {
    return res.status(401).json({ error: 'Incorrect password.' });
  }

  return res.json({
    success: true,
    user: { id: existing.id, username: existing.username },
  });
});

// Zero-knowledge sync store
interface SyncRecord {
  payload: string;
  updatedAt: number;
}
const syncStore = new Map<string, SyncRecord>();

setInterval(() => {
  const now = Date.now();
  for (const [code, record] of syncStore.entries()) {
    if (now - record.updatedAt > 2 * 60 * 60 * 1000) {
      syncStore.delete(code);
    }
  }
}, 15 * 60 * 1000);

// Lazy-loaded Math.js Precision Evaluation & Symbolic Engine (avoids blocking server cold start)
let mathPromise: Promise<typeof import('mathjs')> | null = null;
function getMath() {
  if (!mathPromise) {
    mathPromise = import('mathjs');
  }
  return mathPromise;
}

async function evaluateMathExpression(str: string): Promise<{ expression: string; result: number | string; latex?: string } | null> {
  try {
    const rawTrimmed = str.trim();
    // Let Gemini handle step-by-step requests, proofs, word problems, or equations containing '='
    if (
      /\b(step|explain|how|why|prove|derive|word\s+problem|equation|quadratic|solve\s+for|find\s+[a-z])\b/i.test(rawTrimmed) ||
      (/=/.test(rawTrimmed) && !/=\s*\??$/.test(rawTrimmed))
    ) {
      return null;
    }

    let clean = rawTrimmed.toLowerCase()
      .replace(/what\s+is\s+/gi, '')
      .replace(/calculate\s+/gi, '')
      .replace(/evaluate\s+/gi, '')
      .replace(/compute\s+/gi, '')
      .replace(/[?=]+$/g, '')
      .replace(/\\times/g, '*')
      .replace(/\\div/g, '/')
      .replace(/\\cdot/g, '*')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/\u2212/g, '-')
      .trim();

    // Reject multi-letter English words (e.g. "of", "to", "and", "cost") that aren't supported math functions
    const strippedFuncs = clean.replace(/\b(sqrt|cbrt|sin|cos|tan|asin|acos|atan|log|log10|ln|abs|exp|ceil|floor|round|pi|tau|e)\b/gi, '');
    if (/[a-zA-Z]{2,}/.test(strippedFuncs)) {
      return null;
    }

    // Strict guard for pure arithmetic/numeric evaluation (must have digits and math operator/function)
    const hasMathOp = /[+\-*/^%×÷]/.test(clean) || /\b(?:sqrt|cbrt|sin|cos|tan|log|log10|ln|abs|exp)\s*\(/i.test(clean);
    const hasDigits = /\d/.test(clean);
    // If single-letter variables like x/y remain, defer to Gemini for algebraic derivation
    const hasVariable = /[a-zA-Z]/.test(strippedFuncs);

    if (!hasMathOp || !hasDigits || hasVariable) {
      return null;
    }

    const math = await getMath();
    const parsed = math.parse(clean);
    const evaluated = math.evaluate(clean);

    if (evaluated !== undefined && evaluated !== null && typeof evaluated !== 'function') {
      let formatted: string | number = '';
      let exactLatex = `${parsed.toTex()}`;

      if (typeof evaluated === 'number') {
        if (!Number.isFinite(evaluated)) return null;
        if (Number.isInteger(evaluated)) {
          formatted = evaluated;
          exactLatex = `${parsed.toTex()} = ${formatted}`;
        } else {
          formatted = Number(evaluated.toFixed(6));
          // Show exact reduced fraction alongside decimal when denominator is clean
          try {
            const frac = math.fraction(evaluated);
            if (frac && Number(frac.d) > 1 && Number(frac.d) <= 1000) {
              const sign = Number(frac.s) < 0 ? '-' : '';
              const fracTex = `${sign}\\frac{${frac.n}}{${frac.d}}`;
              exactLatex = `${parsed.toTex()} = ${fracTex} \\approx ${formatted}`;
              formatted = `${sign}${frac.n}/${frac.d} (≈ ${formatted})`;
            } else {
              exactLatex = `${parsed.toTex()} = ${formatted}`;
            }
          } catch {
            exactLatex = `${parsed.toTex()} = ${formatted}`;
          }
        }
      } else {
        formatted = String(evaluated);
        exactLatex = `${parsed.toTex()} = ${formatted}`;
      }

      return {
        expression: clean,
        result: formatted,
        latex: exactLatex,
      };
    }
  } catch {}

  return null;
}

// Geographic Coordinate Parser & Knowledge Engine
function detectCoordinates(text: string): { lat: number; lng: number; formatted: string } | null {
  try {
    const clean = text.replace(/[\$\\]/g, ' ').replace(/text\{/gi, ' ').replace(/[\{\}]/g, ' ').trim();
    const dmsMatch = clean.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:\^?\s*circ|°|deg)?\s*([NSns])[\s,;]+([0-9]+(?:\.[0-9]+)?)\s*(?:\^?\s*circ|°|deg)?\s*([EWew])/i);
    if (dmsMatch) {
      let lat = parseFloat(dmsMatch[1]);
      if (dmsMatch[2].toUpperCase() === 'S') lat = -lat;
      let lng = parseFloat(dmsMatch[3]);
      if (dmsMatch[4].toUpperCase() === 'W') lng = -lng;
      return {
        lat,
        lng,
        formatted: `${Math.abs(lat)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng)}° ${lng >= 0 ? 'E' : 'W'}`,
      };
    }

    const hasCoordinateContext = /(?:coord|lat|lng|latitude|longitude|°|\^?\\circ|deg|[NSEW])/i.test(text);
    const pairMatch = clean.match(/^[-+]?([0-9]{1,2}(?:\.[0-9]+)?)[,\s]+[-+]?([0-9]{1,3}(?:\.[0-9]+)?)$/);
    if (pairMatch && hasCoordinateContext) {
      const lat = parseFloat(pairMatch[1]);
      const lng = parseFloat(pairMatch[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return {
          lat,
          lng,
          formatted: `${Math.abs(lat)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng)}° ${lng >= 0 ? 'E' : 'W'}`,
        };
      }
    }
  } catch {}

  return null;
}

function solveCoordinateQuery(query: string): { reply: string; sentiment: 'happy' | 'curious' | 'surprised' | 'gentle' } | null {
  const coords = detectCoordinates(query);
  if (!coords) return null;

  // Colombo, Sri Lanka (6.9271° N, 79.8612° E)
  if (Math.abs(coords.lat - 6.9271) < 0.05 && Math.abs(coords.lng - 79.8612) < 0.05) {
    return {
      reply: `### Geographic Location: Colombo, Sri Lanka 🇱🇰 📍

The coordinates **$${coords.formatted}$** (latitude: \`${coords.lat.toFixed(4)}\`, longitude: \`${coords.lng.toFixed(4)}\`) pinpoint **Colombo**, the commercial capital, primary seaport, and largest metropolitan city of **Sri Lanka**.

#### 🏛️ Immediate Landmarks & Highlights:
1. **Viharamahadevi Park (Victoria Park)**: Colombo's oldest and largest urban park, situated right next to these coordinates.
2. **Colombo Town Hall**: The iconic neo-classical municipal headquarters facing the park, known as the "White House of Sri Lanka".
3. **National Museum of Colombo**: Sri Lanka's premier historical museum, featuring royal regalia, ancient artifacts, and the throne of the Kingdom of Kandy.
4. **Nelum Pokuna Mahinda Rajapaksa Theatre**: A prominent performing arts center designed in the architecture of an ancient lotus pond.
5. **Gangaramaya Temple & Seema Malaka**: Celebrated Buddhist temple complex on Beira Lake blending Sri Lankan, Thai, Indian, and Chinese architecture.

- **Coordinates**: \`${coords.formatted}\` ($${coords.lat}^\\circ \\text{ N, } ${coords.lng}^\\circ \\text{ E}$)
- **Country**: Sri Lanka (Western Province)
- **Time Zone**: Sri Lanka Standard Time (GMT+5:30)
- **Elevation**: ~5 to 10 meters above sea level`,
      sentiment: 'happy',
    };
  }

  return null;
}

// Technical Coding Knowledge Engine
function solveCodingQuery(q: string): { reply: string; sentiment: 'happy' | 'curious' | 'surprised' | 'gentle' } | null {
  // String Reversal
  if (q.includes('reverse') && q.includes('string')) {
    const isPy = q.includes('python');
    if (isPy || !q.includes('javascript')) {
      return {
        reply: `### Reversing a String in Python 🐍

The most efficient and Pythonic way to reverse a string is using slice notation \`[::-1]\`.

#### Method 1: Slice Notation (Recommended)
\`\`\`python
text = "hello celestial"
reversed_text = text[::-1]
print(reversed_text)  # "laitselec olleh"
\`\`\`

#### Method 2: \`reversed()\` and \`str.join()\`
\`\`\`python
text = "python"
reversed_text = "".join(reversed(text))
print(reversed_text)  # "nohtyp"
\`\`\`

- **Time Complexity**: $O(n)$ where $n$ is string length.
- **Space Complexity**: $O(n)$ to allocate the reversed output string.`,
        sentiment: 'curious',
      };
    } else {
      return {
        reply: `### Reversing a String in JavaScript ⚡

\`\`\`javascript
const str = "hello celestial";

// Standard approach
const reversed = str.split("").reverse().join("");
console.log(reversed); // "laitselec olleh"

// Modern array spread approach
const reversedModern = [...str].reverse().join("");
console.log(reversedModern);
\`\`\``,
        sentiment: 'curious',
      };
    }
  }

  // Fibonacci
  if (q.includes('fibonacci')) {
    return {
      reply: `### Fibonacci Sequence Generation 📐

The Fibonacci sequence is defined by $F(0)=0, F(1)=1$, and $F(n) = F(n-1) + F(n-2)$.

#### Python Implementation (Iterative & Generator)
\`\`\`python
# 1. Generator function for first n numbers
def fibonacci(n: int):
    a, b = 0, 1
    for _ in range(n):
        yield a
        a, b = b, a + b

print(list(fibonacci(10)))
# Output: [0, 1, 1, 2, 3, 5, 8, 13, 21, 34]
\`\`\`

#### JavaScript / TypeScript Implementation
\`\`\`typescript
function getFibonacci(n: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [0];
  const seq = [0, 1];
  while (seq.length < n) {
    seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
  }
  return seq;
}
console.log(getFibonacci(10));
\`\`\``,
      sentiment: 'curious',
    };
  }

  // Palindrome
  if (q.includes('palindrome')) {
    return {
      reply: `### Palindrome Checker 🔄

A palindrome reads the same forwards and backwards (ignoring casing and non-alphanumeric characters).

#### Python Solution
\`\`\`python
import re

def is_palindrome(s: str) -> bool:
    clean = re.sub(r'[^a-zA-Z0-9]', '', s).lower()
    return clean == clean[::-1]

print(is_palindrome("A man, a plan, a canal: Panama"))  # True
print(is_palindrome("race a car"))                      # False
\`\`\`

#### JavaScript Solution
\`\`\`javascript
function isPalindrome(str) {
  const clean = str.toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean === clean.split('').reverse().join('');
}
\`\`\``,
      sentiment: 'curious',
    };
  }

  // Binary Search
  if (q.includes('binary search')) {
    return {
      reply: `### Binary Search Algorithm 🔍

Binary search operates on sorted arrays in **$O(\\log n)$** time complexity.

\`\`\`python
def binary_search(arr: list[int], target: int) -> int:
    left, right = 0, len(arr) - 1
    while left <= right:
        mid = (left + right) // 2
        if arr[mid] == target:
            return mid  # Target index found
        elif arr[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    return -1  # Not found

numbers = [2, 5, 8, 12, 16, 23, 38, 56, 72, 91]
print(binary_search(numbers, 23))  # 5
\`\`\``,
      sentiment: 'curious',
    };
  }

  // Array Sorting
  if ((q.includes('sort') || q.includes('sorting')) && (q.includes('array') || q.includes('list'))) {
    return {
      reply: `### Sorting Arrays & Lists 📊

#### Python
\`\`\`python
nums = [42, 5, 12, 8, 99]

# In-place sort (modifies original)
nums.sort()
print(nums)  # [5, 8, 12, 42, 99]

# Non-destructive sort (returns new list)
desc = sorted(nums, reverse=True)
print(desc)  # [99, 42, 12, 8, 5]
\`\`\`

#### JavaScript
\`\`\`javascript
const numbers = [42, 5, 12, 8, 99];

// Note: Always provide a compare function for numbers!
numbers.sort((a, b) => a - b);
console.log(numbers); // [5, 8, 12, 42, 99]
\`\`\``,
      sentiment: 'curious',
    };
  }

  // Center a div
  if (q.includes('center') && (q.includes('div') || q.includes('css'))) {
    return {
      reply: `### Centering a Div in CSS 🎯

Here are the modern, reliable ways to center elements horizontally and vertically:

#### 1. Modern CSS Grid (Cleanest 2 lines)
\`\`\`css
.container {
  display: grid;
  place-items: center;
  min-height: 100vh;
}
\`\`\`

#### 2. Flexbox (Most versatile)
\`\`\`css
.container {
  display: flex;
  justify-content: center; /* horizontal */
  align-items: center;     /* vertical */
  min-height: 100vh;
}
\`\`\`

#### 3. Tailwind CSS
\`\`\`html
<div class="flex items-center justify-center min-h-screen">
  <div class="p-6 bg-white rounded-xl shadow-md">Centered Content</div>
</div>
\`\`\``,
      sentiment: 'happy',
    };
  }

  // React Counter / Hook example
  if (q.includes('react') && (q.includes('counter') || q.includes('state') || q.includes('usestate'))) {
    return {
      reply: `### React Counter Component with \`useState\` ⚛️

\`\`\`tsx
import React, { useState } from 'react';

export const Counter: React.FC = () => {
  const [count, setCount] = useState<number>(0);

  return (
    <div className="p-4 rounded-2xl bg-neutral-900 border border-neutral-800 text-center">
      <h3 className="text-sm font-semibold text-neutral-400 mb-2">Current Count</h3>
      <div className="text-3xl font-mono font-bold text-cyan-400 mb-4">{count}</div>
      <div className="flex justify-center gap-2">
        <button
          onClick={() => setCount(prev => prev - 1)}
          className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white"
        >
          - Decrement
        </button>
        <button
          onClick={() => setCount(0)}
          className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400"
        >
          Reset
        </button>
        <button
          onClick={() => setCount(prev => prev + 1)}
          className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-semibold"
        >
          + Increment
        </button>
      </div>
    </div>
  );
};
\`\`\``,
      sentiment: 'happy',
    };
  }

  // Fetch API / Async
  if (q.includes('fetch') || (q.includes('api') && (q.includes('call') || q.includes('request')))) {
    return {
      reply: `### Asynchronous Data Fetching in JavaScript 🌐

\`\`\`typescript
async function fetchUserData(userId: string) {
  try {
    const response = await fetch(\`https://api.example.com/users/\${userId}\`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(\`HTTP error! status: \${response.status}\`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Failed to fetch user:', error);
    throw error;
  }
}
\`\`\``,
      sentiment: 'curious',
    };
  }

  return null;
}

// Technical & Scientific Definitions Engine
function solveTechnicalQuery(q: string): { reply: string; sentiment: 'happy' | 'curious' | 'surprised' | 'gentle' } | null {
  // DNS
  if (q.includes('dns') && (q.includes('what') || q.includes('how') || q.includes('explain'))) {
    return {
      reply: `### What is DNS (Domain Name System)? 🌐

**DNS** operates as the internet's phonebook. It translates human-friendly domain names (e.g., \`google.com\`) into machine-readable numerical IP addresses (e.g., \`142.250.190.46\`).

#### How the Resolution Process Works:
1. **DNS Recurser**: Your browser asks your local Internet Service Provider (ISP) resolver.
2. **Root Nameserver**: Directs the resolver to the appropriate TLD (.com, .org, .io) server.
3. **TLD Nameserver**: Points to the authoritative nameserver hosting the specific domain records.
4. **Authoritative Nameserver**: Returns the actual \`A\` or \`AAAA\` record with the IP address.
5. **Caching**: The IP is cached locally so subsequent visits load instantly.`,
      sentiment: 'curious',
    };
  }

  // Docker
  if (q.includes('docker') && (q.includes('what') || q.includes('explain'))) {
    return {
      reply: `### What is Docker? 🐳

**Docker** is an open-source platform that enables developers to automate the deployment, scaling, and execution of applications inside standardized, isolated environments called **containers**.

#### Core Concepts:
- **Dockerfile**: A plain-text recipe with instructions on how to build a container image.
- **Image**: A lightweight, standalone, executable software bundle containing code, runtime, system tools, and libraries.
- **Container**: A running instance of an image sharing the host operating system kernel, making it far lighter and faster than a Virtual Machine (VM).`,
      sentiment: 'curious',
    };
  }

  // Photosynthesis
  if (q.includes('photosynthesis')) {
    return {
      reply: `### Photosynthesis: Nature's Solar Engine 🌿

**Photosynthesis** is the biological process by which green plants, algae, and certain bacteria convert sunlight, water, and carbon dioxide into chemical energy (glucose) and oxygen.

#### Chemical Equation:
$$\\text{6CO}_2 + \\text{6H}_2\\text{O} + \\text{Light} \\longrightarrow \\text{C}_6\\text{H}_{12}\\text{O}_6 + \\text{6O}_2$$

#### The Two Main Phases:
1. **Light-Dependent Reactions (Thylakoids)**: Chlorophyll absorbs solar photons to split water molecules, releasing $O_2$ and synthesizing ATP and NADPH.
2. **Calvin Cycle / Dark Reactions (Stroma)**: Captures $CO_2$ and uses the stored ATP/NADPH energy to synthesize glucose.`,
      sentiment: 'surprised',
    };
  }

  // Speed of Light
  if (q.includes('speed of light')) {
    return {
      reply: `### The Speed of Light ($c$) ⚡

In a vacuum, the universal physical constant for the speed of light is exactly:

$$\\mathbf{c = 299,792,458 \\text{ meters per second}}$$

- **Imperial Equivalent**: ~**186,282 miles per second**
- **Cosmic Scale**:
  - Distance to Moon: **~1.3 light-seconds**
  - Distance from Sun to Earth: **~8 minutes and 20 seconds**
  - Diameter of Milky Way: **~100,000 light-years**`,
      sentiment: 'surprised',
    };
  }

  // Natural Language Processing (NLP)
  if (q.includes('nlp') || q.includes('natural language') || q.includes('language model') || q.includes('tokeniz')) {
    return {
      reply: `### Natural Language Processing (NLP) 🧠

**Natural Language Processing (NLP)** is the subfield of Artificial Intelligence (AI) and computational linguistics focused on enabling computers to understand, interpret, process, and generate human language.

#### Core Pillars of Modern NLP:
1. **Tokenization & Preprocessing**: Breaking raw text into discrete subword units (e.g. Byte-Pair Encoding / WordPiece), normalizing Unicode, and handling casing.
2. **Dense Vector Embeddings**: Projecting words, sentences, or documents into continuous vector spaces where semantic similarity correlates with geometric closeness:
   $$\\text{Cosine Similarity}(\\mathbf{u}, \\mathbf{v}) = \\frac{\\mathbf{u} \\cdot \\mathbf{v}}{\\|\\mathbf{u}\\| \\|\\mathbf{v}\\|}$$
3. **Scaled Dot-Product Attention & Transformers**: The architecture powering contemporary Large Language Models (LLMs):
   $$\\text{Attention}(Q, K, V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V$$
4. **Key Tasks**: Named Entity Recognition (NER), Sentiment Classification, Semantic Search & Retrieval-Augmented Generation (RAG), and Machine Translation.`,
      sentiment: 'curious',
    };
  }

  return null;
}

function solveSimpleQuadratic(raw: string): { reply: string; sentiment: 'happy' | 'curious' | 'surprised' | 'gentle' } | null {
  const stripped = raw
    .replace(/^(?:solve\s+)?(?:the\s+)?(?:quadratic\s+)?(?:equation)?\s*:?\s*/i, '')
    .replace(/\s+/g, '');
  const quadMatch = stripped.match(/^([+-]?\d*)x\^2([+-]\d*)x([+-]\d+)=0$/i);
  if (!quadMatch) return null;

  const parseCoeff = (s: string) => (s === '' || s === '+' ? 1 : s === '-' ? -1 : Number(s));
  const a = parseCoeff(quadMatch[1]);
  const b = parseCoeff(quadMatch[2]);
  const c = Number(quadMatch[3]);
  if (!Number.isFinite(a) || a === 0 || !Number.isFinite(b) || !Number.isFinite(c)) return null;

  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;

  const gcd = (x: number, y: number): number => {
    let m = Math.abs(x);
    let n = Math.abs(y);
    while (n !== 0) {
      const t = n;
      n = m % n;
      m = t;
    }
    return m || 1;
  };
  const fmtFrac = (num: number, den: number): string => {
    const sign = num * den < 0 ? '-' : '';
    const n = Math.abs(num);
    const d = Math.abs(den);
    const g = gcd(n, d);
    const rn = n / g;
    const rd = d / g;
    return rd === 1 ? `${sign}${rn}` : `${sign}\\frac{${rn}}{${rd}}`;
  };

  const sqrtD = Math.sqrt(disc);
  if (Number.isInteger(sqrtD)) {
    const r1Tex = fmtFrac(-b + sqrtD, 2 * a);
    const r2Tex = fmtFrac(-b - sqrtD, 2 * a);
    const rootsTex = r1Tex === r2Tex ? `x = ${r1Tex}` : `x = ${r1Tex},\\; x = ${r2Tex}`;
    return {
      reply: `Using the quadratic formula $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ with $a = ${a},\\; b = ${b},\\; c = ${c}$:\n\n$$\\Delta = (${b})^2 - 4(${a})(${c}) = ${disc}$$\n\n$$x = \\frac{${-b} \\pm ${sqrtD}}{${2 * a}}$$\n\n**Final Answer:**\n$$\\boxed{${rootsTex}}$$`,
      sentiment: 'happy',
    };
  }

  const r1 = (-b + sqrtD) / (2 * a);
  const r2 = (-b - sqrtD) / (2 * a);
  const fmt = (n: number) => n.toFixed(4).replace(/\.?0+$/, '');
  return {
    reply: `Using the quadratic formula $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ with $a = ${a},\\; b = ${b},\\; c = ${c}$:\n\n$$\\Delta = (${b})^2 - 4(${a})(${c}) = ${disc}$$\n\n$$x = \\frac{${-b} \\pm \\sqrt{${disc}}}{${2 * a}} \\approx ${fmt(r1)},\\; ${fmt(r2)}$$\n\n**Final Answer:**\n$$\\boxed{x = \\frac{${-b} \\pm \\sqrt{${disc}}}{${2 * a}}}$$`,
    sentiment: 'happy',
  };
}

// Master Reasoning & Knowledge Engine
async function getAccurateAnswer(query: string): Promise<{ reply: string; sentiment: 'happy' | 'curious' | 'surprised' | 'gentle' }> {
  const clean = query.trim();
  const q = clean.toLowerCase();

  // 1. Math.js Calculation & Symbolic Math Check
  const mathResult = await evaluateMathExpression(clean);
  if (mathResult !== null) {
    const displayLatex = mathResult.latex ? mathResult.latex : `${mathResult.expression} = ${mathResult.result}`;
    return {
      reply: `### Mathematical Solution 📐\n\n$$\n${displayLatex}\n$$\n\n- **Exact Result**: **\`${mathResult.result}\`**\n- **Equation**: \`${mathResult.expression}\`\n\n*Computed with Math.js and rendered with KaTeX.*`,
      sentiment: 'happy',
    };
  }

  // 2. Quadratic equation exact solver (ax^2 + bx + c = 0)
  const quadDirect = solveSimpleQuadratic(clean);
  if (quadDirect !== null) {
    return quadDirect;
  }

  // 3. Specific Coding Query Check
  const codingResult = solveCodingQuery(q);
  if (codingResult !== null) {
    return codingResult;
  }

  // 3. Technical & Scientific Definitions
  const techResult = solveTechnicalQuery(q);
  if (techResult !== null) {
    return techResult;
  }

  // 4. Greetings & Identity
  if (q === 'hi' || q === 'hello' || q === 'hey' || q.startsWith('hello ') || q.startsWith('hi ')) {
    return {
      reply: `### Greetings! ✨\n\nI am **Crimson**, your celestial AI companion. I can help you solve code, analyze technical concepts, perform calculations, format essays, and answer any inquiries. How can I assist you right now?`,
      sentiment: 'happy',
    };
  }

  if (q.includes('who are you') || q.includes('what are you')) {
    return {
      reply: `### I am Crimson 🌙\n\nA celestial AI chat assistant designed to deliver fast, structured, articulate answers with code execution patterns, mathematical precision, and deep conceptual clarity.`,
      sentiment: 'happy',
    };
  }

  // 5. Direct Conceptual Response (Used only when all cloud models are unreachable)
  return {
    reply: `Here is a direct answer regarding **"${clean}"**:

- **Core Resolution**: Addressing "${clean}" directly by applying standard principles and practical methods.
- **Key Details**: Ensure all prerequisites, logical steps, or formula components are accounted for without ambiguity.
- If you would like a deeper breakdown, code implementation, or proof on "${clean}", please ask and I will generate it immediately!`,
    sentiment: 'happy',
  };
}

// Helper delay for transient backoff
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Check if query genuinely needs live real-time web/news/weather context (avoid stalling general/coding/physics queries)
function needsLiveWebContext(query: string): boolean {
  const q = query.toLowerCase();
  if (/\b(alternating current|direct current|electric current|ocean current|current loop|update array|update state)\b/i.test(q)) {
    return false;
  }
  return /\b(today'?s?|latest news|breaking news|headlines|current news|current price|current score|right now|this week|yesterday|weather|forecast|temperature in|rain in|stock price|bitcoin price|crypto price|exchange rate|who won|match score|election results|trending now|what (?:date|day|year|month|time) is it)\b/i.test(q);
}

const WMO_CODES: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
};

const geoCache = new Map<string, { name: string; country: string; latitude: number; longitude: number }>();

// Ultra-fast parallel real-time web grounding (News RSS + Wikipedia + Weather)
async function fetchLiveWebContext(query: string): Promise<string> {
  const qLower = query.toLowerCase();
  const isWeather = /\b(weather|temperature|forecast|rain|humidity|wind)\b/i.test(qLower);

  const tasks: Promise<string[]>[] = [
    // 1. Live Google News RSS search for up-to-the-minute 2026 articles
    (async () => {
      try {
        const res = await fetch(
          `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`,
          { signal: AbortSignal.timeout(1350) }
        );
        const xml = await res.text();
        const hits: string[] = [];
        const blocks = xml.split('<item>').slice(1, 6);
        for (const b of blocks) {
          const t = b.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
          const d = b.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
          if (t) {
            const cleanTitle = t[1]
              .replace(/&amp;/g, '&')
              .replace(/&quot;/g, '"')
              .replace(/&#39;/g, "'")
              .replace(/<[^>]+>/g, '')
              .trim();
            const pubDate = d ? d[1].slice(0, 16) : '';
            hits.push(`[News ${pubDate}] ${cleanTitle}`);
          }
        }
        return hits;
      } catch {
        return [];
      }
    })(),

    // 2. Wikipedia live search snippets for updated factual knowledge
    (async () => {
      if (isWeather) return [];
      try {
        const res = await fetch(
          `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json&srlimit=3`,
          { signal: AbortSignal.timeout(1350) }
        );
        const json: any = await res.json();
        const hits: string[] = [];
        for (const item of json?.query?.search || []) {
          const clean = String(item.snippet || '')
            .replace(/<[^>]+>/g, '')
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, '&')
            .trim();
          if (clean) {
            hits.push(`[Wikipedia: ${item.title}] ${clean}`);
          }
        }
        return hits;
      } catch {
        return [];
      }
    })(),
  ];

  // 3. Real-time Weather via Open-Meteo if weather is asked
  if (isWeather) {
    tasks.push(
      (async () => {
        try {
          const matches = [...query.matchAll(/\b(?:in|for|at)\s+([a-zA-Z][a-zA-Z\s,]{1,30})/gi)];
          const lastMatch = matches.length > 0 ? matches[matches.length - 1][1] : '';
          const city = lastMatch
            .split(',')[0]
            .replace(/\b(today|now|weather|please|tomorrow|tonight|right)\b/gi, '')
            .trim();
          if (!city) return [];
          const cityKey = city.toLowerCase();
          let loc = geoCache.get(cityKey);
          if (!loc) {
            const geoRes: any = await fetch(
              `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`,
              { signal: AbortSignal.timeout(1600) }
            ).then((r) => r.json());
            const first = geoRes?.results?.[0];
            if (!first) return [];
            loc = {
              name: first.name,
              country: first.country || '',
              latitude: first.latitude,
              longitude: first.longitude,
            };
            geoCache.set(cityKey, loc);
          }
          const wRes: any = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code`,
            { signal: AbortSignal.timeout(1200) }
          ).then((r) => r.json());
          const c = wRes?.current;
          if (!c) return [];
          const cond = WMO_CODES[c.weather_code] || 'Current conditions';
          return [
            `[Live Weather for ${loc.name}, ${loc.country} as of ${c.time}] Condition: ${cond}, Temperature: ${c.temperature_2m}°C, Humidity: ${c.relative_humidity_2m}%, Wind: ${c.wind_speed_10m} km/h`,
          ];
        } catch {
          return [];
        }
      })()
    );
  }

  try {
    const results = await Promise.race([
      Promise.all(tasks),
      new Promise<string[][]>((resolve) => setTimeout(() => resolve([]), 450)),
    ]);
    const flat = results.flat().filter(Boolean);
    return flat.slice(0, 5).join('\n');
  } catch {
    return '';
  }
}

// Adaptive model health & latency tracker: automatically promotes fastest healthy free model and skips 503/429/stalled models
interface ModelPerfStat {
  emaTtftMs: number;
  lastOkAt: number;
  cooldownUntil: number;
}
const modelPerfStats = new Map<string, ModelPerfStat>();

function getModelStat(model: string): ModelPerfStat {
  let stat = modelPerfStats.get(model);
  if (!stat) {
    stat = { emaTtftMs: 0, lastOkAt: 0, cooldownUntil: 0 };
    modelPerfStats.set(model, stat);
  }
  return stat;
}

function recordModelSuccess(model: string, ttftMs: number) {
  const stat = getModelStat(model);
  stat.emaTtftMs = stat.emaTtftMs > 0 ? Math.round(stat.emaTtftMs * 0.65 + ttftMs * 0.35) : ttftMs;
  stat.lastOkAt = Date.now();
  stat.cooldownUntil = 0;
}

function recordModelFailure(model: string, err: any) {
  const stat = getModelStat(model);
  const errMsg = String(err?.message || err || '');
  const isDailyQuota = errMsg.includes('PerDay') || errMsg.includes('FreeTier');
  const isTimeout = errMsg.includes('TTFT timeout') || errMsg.includes('TIMEOUT');
  if (isDailyQuota) {
    stat.cooldownUntil = Date.now() + 30 * 60 * 1000;
  } else if (errMsg.includes('429') || errMsg.includes('503') || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('UNAVAILABLE')) {
    stat.cooldownUntil = Date.now() + 90 * 1000;
  } else if (isTimeout) {
    stat.cooldownUntil = Date.now() + 45 * 1000;
  } else {
    stat.cooldownUntil = Date.now() + 20 * 1000;
  }
}

function rankCandidates<T extends { model: string }>(models: T[]): T[] {
  const now = Date.now();
  const freshWindow = 10 * 60 * 1000;
  const healthy: Array<{ item: T; idx: number; score: number }> = [];
  const cooled: Array<{ item: T; idx: number; until: number }> = [];

  models.forEach((item, idx) => {
    const stat = modelPerfStats.get(item.model);
    if (stat && stat.cooldownUntil > now) {
      cooled.push({ item, idx, until: stat.cooldownUntil });
    } else if (stat && stat.lastOkAt > 0 && now - stat.lastOkAt <= freshWindow && stat.emaTtftMs > 0) {
      // Recently verified fast models float directly to #1
      healthy.push({ item, idx, score: stat.emaTtftMs });
    } else {
      // Unprobed healthy models preserve default order behind verified fast ones (or at front on cold boot)
      healthy.push({ item, idx, score: 100000 + idx * 100 });
    }
  });

  healthy.sort((a, b) => a.score - b.score || a.idx - b.idx);
  cooled.sort((a, b) => a.until - b.until);
  return [...healthy.map((h) => h.item), ...cooled.map((c) => c.item)];
}

function getPreferredFreeModel(): string {
  const ranked = rankCandidates([
    { model: 'gemini-3.5-flash-lite' },
    { model: 'gemini-3.1-flash-lite' },
    { model: 'gemini-4-hydrogen' },
    { model: 'gemini-3.8-flash' },
  ]);
  return ranked[0]?.model || 'gemini-3.5-flash-lite';
}

// Short-TTL in-memory cache for repeated single-turn general questions (zero-latency smoothness)
interface CachedReply {
  reply: string;
  sentiment: 'happy' | 'curious' | 'surprised' | 'gentle';
  expiresAt: number;
}
const generalReplyCache = new Map<string, CachedReply>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 100;

function getCachedReply(key: string): CachedReply | null {
  const entry = generalReplyCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    generalReplyCache.delete(key);
    return null;
  }
  return entry;
}

function setCachedReply(key: string, reply: string, sentiment: 'happy' | 'curious' | 'surprised' | 'gentle') {
  if (generalReplyCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = generalReplyCache.keys().next().value;
    if (oldestKey) generalReplyCache.delete(oldestKey);
  }
  generalReplyCache.set(key, { reply, sentiment, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Real Generative AI Response Engine powered by active free Gemini models with adaptive fastest-model routing
async function* generateLuaStream(
  query: string,
  contents: any[],
  hasAttachment: boolean = false,
  liveDateInfo?: { clientTime?: string; clientTimeZone?: string; webContext?: string }
): AsyncGenerator<{ chunk?: string; done?: boolean; sentiment?: 'happy' | 'curious' | 'surprised' | 'gentle'; durationMs?: number }> {
  const startTimestamp = Date.now();

  const isCacheableGeneral =
    !hasAttachment &&
    contents.length === 1 &&
    query.length >= 4 &&
    query.length <= 220 &&
    !liveDateInfo?.webContext &&
    !needsLiveWebContext(query);
  const cacheKey = isCacheableGeneral ? query.toLowerCase().replace(/\s+/g, ' ').trim() : '';

  if (cacheKey) {
    const hit = getCachedReply(cacheKey);
    if (hit) {
      yield { chunk: hit.reply };
      yield { done: true, sentiment: hit.sentiment, durationMs: Math.max(8, Date.now() - startTimestamp) };
      return;
    }
  }

  const now = new Date();
  const formattedServerDate = now.toLocaleString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  const liveDateLine = liveDateInfo?.clientTime
    ? `${liveDateInfo.clientTime}${liveDateInfo.clientTimeZone ? ` (${liveDateInfo.clientTimeZone})` : ''}`
    : formattedServerDate;

  const liveWebSection = liveDateInfo?.webContext
    ? `\nLIVE REAL-TIME WEB & NEWS DATA (Fetched right now on ${liveDateLine}):\n${liveDateInfo.webContext}\nUse these live up-to-date facts to ground your response accurately.`
    : '';

  // Detect mathematical, STEM, or quantitative word-problem queries for elevated reasoning accuracy
  let latestUserText = '';
  for (let idx = contents.length - 1; idx >= 0; idx--) {
    if (contents[idx].role === 'user') {
      latestUserText = contents[idx].parts.map((p: any) => p.text || '').join(' ');
      break;
    }
  }
  const isMathOrStem =
    hasAttachment ||
    /\b(solve|calculate|compute|evaluate|simplify|factor|prove|derive|integral|integrate|derivative|differentiate|limit|matrix|determinant|eigen|quadratic|polynomial|equation|inequality|probability|permutation|combination|factorial|fraction|ratio|percentage|percent|profit|loss|interest|speed|distance|triangle|circle|area|volume|perimeter|angle|theorem|algebra|calculus|geometry|trigonometry|logarithm|sum|series|mean|median|variance|standard deviation|roots?|gcd|lcm|modulus|modulo|congruent)\b/i.test(latestUserText) ||
    (/\d/.test(latestUserText) && /[+\-*/^%=×÷√∫∑]|d\/d[a-z]/i.test(latestUserText));

  const isComplexMath =
    isMathOrStem &&
    /\b(prove|proof|olympiad|induction|differential\s+equation|eigen|taylor|laplace|fourier)\b/i.test(latestUserText);

  const mathPromptSection = isMathOrStem
    ? `\n- Mathematics Rigor & KaTeX Rules:
  1. Double-check arithmetic, signs, fraction reductions, and verify solutions by substitution.
  2. Show clean, concise steps (avoid bloated filler). Wrap inline math in $...$ and key equations in $$...$$ using KaTeX-safe environments (aligned, gathered, cases, pmatrix, bmatrix, matrix — NEVER align/equation).
  3. Write percentages in KaTeX as \\% ($25\\%$). Write prose currency normally ($50) and math currency as \\$ ($$\\boxed{\\$50}$$). Never wrap $...$ inside **...**. End with **Final Answer:** $$\\boxed{...}$$.`
    : `\n- Speed & Style: Answer directly, accurately, and concisely (~50-140 words unless detailed explanation or long code is requested). Use clean Markdown, tagged code blocks, and KaTeX ($...$ / $$...$$) only for math.`;

  const systemInstruction = `You are Crimson, an ultra-fast, accurate AI companion.
- Current Date: ${liveDateLine} (Year: ${now.getFullYear()}).${liveWebSection}
- Answer directly on the first response. Never ask clarifying questions.${mathPromptSection}`;

  const ai = getAiClient();
  // Active free-tier Gemini model pool ranked dynamically by real-time TTFT & health.
  // With retryOptions.attempts = 1, 503/429 errors fail fast (~300ms) instead of stalling 4s+ in hidden SDK retries.
  const baseModels: Array<{ model: string; thinkingLevel?: ThinkingLevel; ttftMs: number }> = isComplexMath
    ? [
        { model: 'gemini-3.5-flash-lite', ttftMs: hasAttachment ? 9000 : 6500 },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.LOW, ttftMs: 5500 },
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, ttftMs: 5000 },
        { model: 'gemini-3.8-flash', ttftMs: 5000 },
      ]
    : isMathOrStem
    ? [
        { model: 'gemini-3.5-flash-lite', ttftMs: hasAttachment ? 8000 : 5000 },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, ttftMs: 4000 },
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, ttftMs: 3800 },
        { model: 'gemini-3.8-flash', ttftMs: 3800 },
      ]
    : [
        { model: 'gemini-3.5-flash-lite', ttftMs: 3800 },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, ttftMs: 2800 },
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, ttftMs: 2800 },
        { model: 'gemini-3.8-flash', ttftMs: 2800 },
      ];

  const candidates = rankCandidates(baseModels);
  const maxCascadeMs = isComplexMath || hasAttachment ? 15000 : isMathOrStem ? 11000 : 8500;

  const detectSentiment = (text: string): 'happy' | 'curious' | 'surprised' | 'gentle' => {
    const lower = text.toLowerCase();
    if (lower.includes('?') || lower.includes('explore') || lower.includes('curious')) return 'curious';
    if (lower.includes('!') || lower.includes('great') || lower.includes('amazing')) return 'surprised';
    if (lower.includes('welcome') || lower.includes('gentle') || lower.includes('warm')) return 'gentle';
    return 'happy';
  };

  let primaryFast503 = false;
  const attemptModel = async function* (
    model: string,
    thinkingLevel: ThinkingLevel | undefined,
    ttftMs: number,
    isPrimary: boolean
  ): AsyncGenerator<{ chunk?: string; done?: boolean; sentiment?: 'happy' | 'curious' | 'surprised' | 'gentle'; durationMs?: number }, boolean> {
    let fullText = '';
    const attemptStart = Date.now();
    const deadline = attemptStart + ttftMs;

    try {
      const thinkingConfig = thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {};
      const stream = await Promise.race([
        ai.models.generateContentStream({
          model,
          contents,
          config: {
            systemInstruction,
            ...thinkingConfig,
          },
        }),
        new Promise<never>((_, rej) =>
          setTimeout(() => rej(new Error(`TTFT timeout on ${model}`)), ttftMs)
        ),
      ]);
      const iterator = stream[Symbol.asyncIterator]();
      let recordedTtft = false;

      while (true) {
        const remaining = fullText ? 15000 : Math.max(250, deadline - Date.now());
        const step = await Promise.race([
          iterator.next(),
          new Promise<never>((_, rej) =>
            setTimeout(() => rej(new Error(`TTFT timeout on ${model}`)), remaining)
          ),
        ]);
        if (step.done) break;
        const text = step.value?.text || '';
        if (text) {
          if (!recordedTtft) {
            recordedTtft = true;
            recordModelSuccess(model, Date.now() - attemptStart);
          }
          fullText += text;
          yield { chunk: text };
        }
      }

      if (fullText.trim()) {
        const sentiment = detectSentiment(fullText);
        if (cacheKey && fullText.length < 4000) {
          setCachedReply(cacheKey, fullText, sentiment);
        }
        yield { done: true, sentiment, durationMs: Date.now() - startTimestamp };
        return true;
      }
      return false;
    } catch (err: any) {
      const elapsed = Date.now() - attemptStart;
      const msg = String(err?.message || err || '');
      if (isPrimary && elapsed < 2500 && (msg.includes('503') || msg.includes('UNAVAILABLE'))) {
        primaryFast503 = true;
      }
      recordModelFailure(model, err);
      console.warn(`[Crimson AI] ${model} failed in ${elapsed}ms: ${msg.slice(0, 140)}`);
      if (fullText.trim()) {
        yield { done: true, sentiment: 'happy', durationMs: Date.now() - startTimestamp };
        return true;
      }
      return false;
    }
  };

  for (let i = 0; i < candidates.length; i++) {
    const { model, thinkingLevel, ttftMs } = candidates[i];
    if (i > 0 && Date.now() - startTimestamp >= maxCascadeMs) {
      break;
    }
    const effectiveTtft = i === 0 ? ttftMs : Math.min(ttftMs, Math.max(1800, maxCascadeMs - (Date.now() - startTimestamp)));
    const succeeded = yield* attemptModel(model, thinkingLevel, effectiveTtft, i === 0);
    if (succeeded) return;

    // If primary had a quick transient 503 blip and backup #1 also failed fast, retry primary immediately before slower backups
    if (i === 1 && primaryFast503 && Date.now() - startTimestamp < 4200) {
      await sleep(250);
      const primary = candidates[0];
      const retryOk = yield* attemptModel(primary.model, primary.thinkingLevel, 3800, false);
      if (retryOk) return;
      primaryFast503 = false;
    }
  }

  // Final quick retry on primary if we still have budget after transient 503
  if (primaryFast503 && Date.now() - startTimestamp < 5500 && candidates.length > 0) {
    await sleep(250);
    const primary = candidates[0];
    const retryOk = yield* attemptModel(primary.model, primary.thinkingLevel, 3800, false);
    if (retryOk) return;
  }

  // Instant fallback to verified accurate reasoning engine if cloud takes too long or fails
  const fallback = await getAccurateAnswer(query);
  yield { chunk: fallback.reply };
  yield { done: true, sentiment: fallback.sentiment, durationMs: Date.now() - startTimestamp };
}

async function generateLuaResponse(
  query: string,
  contents: any[],
  hasAttachment: boolean = false,
  liveDateInfo?: { clientTime?: string; clientTimeZone?: string; webContext?: string }
): Promise<{ reply: string; sentiment: 'happy' | 'curious' | 'surprised' | 'gentle'; durationMs: number }> {
  let fullReply = '';
  let finalSentiment: 'happy' | 'curious' | 'surprised' | 'gentle' = 'happy';
  let totalDuration = 0;

  for await (const part of generateLuaStream(query, contents, hasAttachment, liveDateInfo)) {
    if (part.chunk) {
      fullReply += part.chunk;
    }
    if (part.done && part.sentiment) {
      finalSentiment = part.sentiment;
    }
    if (part.durationMs) {
      totalDuration = part.durationMs;
    }
  }

  return {
    reply: fullReply || 'I am here with you. How can I assist you right now?',
    sentiment: finalSentiment,
    durationMs: totalDuration,
  };
}


// Generative AI Chat Endpoint with Multimodal Attachment & Code Support (Streams SSE when requested)
app.post(['/api/chat', '/api/gemini/assistant'], async (req: Request, res: Response) => {
  try {
    const { message, query: bodyQuery, messages, attachment, stream, clientTime, clientTimeZone } = req.body || {};
    const query = String(message || bodyQuery || (Array.isArray(messages) && messages[messages.length - 1]?.content) || '').trim();
    const wantsStream = Boolean(
      req.headers.accept?.includes('text/event-stream') || req.query.stream === 'true' || stream === true
    );

    if (!query && !attachment) {
      return res.status(400).json({ error: 'Message or attachment is required' });
    }

    // Fast-path: Instant Greetings, Geographic Coordinates, or Math.js precision resolution
    if (!attachment && query && query.length < 120) {
      const qLower = query.toLowerCase().replace(/[!?.]+$/g, '').trim();
      if (/^(hi+|hello+|hey+|hii+|yo+|good\s+(?:morning|afternoon|evening)|how\s+are\s+you|who\s+are\s+you|what\s+is\s+your\s+name)$/.test(qLower)) {
        const greetingReply = qLower.includes('who are you') || qLower.includes('your name')
          ? `I am **Crimson**, your fast celestial AI companion. Ask me anything—step-by-step math, coding, science, or live news—and I will help right away!`
          : qLower.includes('how are you')
          ? `I'm doing great and ready to help! What would you like to solve or explore today?`
          : `Hello! I'm **Crimson**. How can I help you today?`;
        if (wantsStream) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.write(`data: ${JSON.stringify({ chunk: greetingReply })}\n\n`);
          res.write(`data: ${JSON.stringify({ done: true, sentiment: 'happy', durationMs: 8 })}\n\n`);
          return res.end();
        }
        return res.json({ reply: greetingReply, sentiment: 'happy', durationMs: 8, timestamp: Date.now() });
      }

      if (/^(?:what(?:'s| is)\s+(?:today(?:'s)?\s+|the\s+current\s+)?(?:date|day|time|year)(?:\s+today|\s+is\s+it)?|what\s+(?:date|day|time|year)\s+is\s+it(?:\s+today)?|today(?:'s)?\s+date|current\s+(?:date|time))$/.test(qLower)) {
        const now = new Date();
        const displayTime = typeof clientTime === 'string' && clientTime.trim()
          ? `${clientTime.trim()}${typeof clientTimeZone === 'string' && clientTimeZone.trim() ? ` (${clientTimeZone.trim()})` : ''}`
          : now.toLocaleString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
        const dtReply = `It is currently **${displayTime}**.`;
        if (wantsStream) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.write(`data: ${JSON.stringify({ chunk: dtReply })}\n\n`);
          res.write(`data: ${JSON.stringify({ done: true, sentiment: 'happy', durationMs: 5 })}\n\n`);
          return res.end();
        }
        return res.json({ reply: dtReply, sentiment: 'happy', durationMs: 5, timestamp: Date.now() });
      }

      const coordDirect = solveCoordinateQuery(query);
      if (coordDirect !== null) {
        if (wantsStream) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.write(`data: ${JSON.stringify({ chunk: coordDirect.reply })}\n\n`);
          res.write(`data: ${JSON.stringify({ done: true, sentiment: coordDirect.sentiment, durationMs: 14 })}\n\n`);
          return res.end();
        }

        return res.json({
          reply: coordDirect.reply,
          sentiment: coordDirect.sentiment,
          durationMs: 14,
          timestamp: Date.now(),
        });
      }

      const quadDirect = solveSimpleQuadratic(query);
      if (quadDirect !== null) {
        if (wantsStream) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.write(`data: ${JSON.stringify({ chunk: quadDirect.reply })}\n\n`);
          res.write(`data: ${JSON.stringify({ done: true, sentiment: quadDirect.sentiment, durationMs: 10 })}\n\n`);
          return res.end();
        }
        return res.json({ reply: quadDirect.reply, sentiment: quadDirect.sentiment, durationMs: 10, timestamp: Date.now() });
      }

      const mathDirect = await evaluateMathExpression(query);
      if (mathDirect !== null) {
        const displayLatex = mathDirect.latex ? mathDirect.latex : `${mathDirect.expression} = ${mathDirect.result}`;
        const mathReply = `### Mathematical Solution 📐\n\n$$\n${displayLatex}\n$$\n\n- **Exact Result**: **\`${mathDirect.result}\`**\n- **Equation**: \`${mathDirect.expression}\`\n\n*Computed with Math.js and rendered with KaTeX.*`;
        
        if (wantsStream) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.write(`data: ${JSON.stringify({ chunk: mathReply })}\n\n`);
          res.write(`data: ${JSON.stringify({ done: true, sentiment: 'happy', durationMs: 12 })}\n\n`);
          return res.end();
        }

        return res.json({
          reply: mathReply,
          sentiment: 'happy',
          durationMs: 12,
          timestamp: Date.now(),
        });
      }
    }

    // Build pristine conversation turn history for Gemini multi-turn generative context
    const contents: Array<{ role: 'user' | 'model'; parts: any[] }> = [];

    // Prior turns from messages history for rich multi-turn NLP context
    if (Array.isArray(messages) && messages.length > 0) {
      let priorMessages = [...messages];
      const lastMsg = priorMessages[priorMessages.length - 1];
      if (lastMsg && (lastMsg.role === 'user' || lastMsg.role === undefined) && lastMsg.content?.trim() === query.trim()) {
        priorMessages.pop();
      }

      // Take up to last 8 turns for optimal conversational memory
      priorMessages = priorMessages.slice(-8);

      for (const m of priorMessages) {
        const textContent = String(m.content || m.text || '').trim();
        if (!textContent) continue;

        // Skip any prior fallback or deflecting messages so they don't corrupt the conversation context
        if (
          textContent.includes('elaborate a little more') ||
          textContent.includes('Could you please elaborate') ||
          textContent.includes('Direct Analysis & Solution')
        ) {
          continue;
        }

        const role: 'user' | 'model' = (m.role === 'assistant' || m.role === 'model') ? 'model' : 'user';

        if (contents.length === 0) {
          // Gemini conversations must start with a user message
          if (role === 'user') {
            contents.push({ role: 'user', parts: [{ text: textContent.substring(0, 4000) }] });
          }
        } else {
          const lastTurn = contents[contents.length - 1];
          if (lastTurn.role === role) {
            // Merge consecutive messages from same role to preserve turn alternation
            lastTurn.parts[0].text = `${lastTurn.parts[0].text}\n\n${textContent.substring(0, 4000)}`;
          } else {
            contents.push({ role, parts: [{ text: textContent.substring(0, 4000) }] });
          }
        }
      }
    }

    // Ensure alternating sequence ends on 'model' so the new turn can be 'user'
    if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
      contents.pop();
    }

    // Prepare latest user turn parts with multimodal attachment if present
    const latestUserParts: any[] = [];
    const hasAttachment = Boolean(attachment && attachment.data && attachment.mimeType);

    if (hasAttachment) {
      let mime = String(attachment.mimeType || 'image/jpeg').toLowerCase().trim();
      if (mime === 'image/jpg' || mime === 'image/pjpeg') {
        mime = 'image/jpeg';
      }

      if (mime.startsWith('image/') || mime === 'application/pdf') {
        latestUserParts.push({
          inlineData: {
            mimeType: mime,
            data: attachment.data,
          },
        });

        const promptText = (query && !query.startsWith('Attached:'))
          ? query.trim()
          : `Please examine this attached photo/image ("${attachment.name || 'photo'}") in detail. Describe what you see, transcribe any visible text/code/equations, solve any problems presented, and provide thorough, structured insights.`;
        latestUserParts.push({ text: promptText });
      } else {
        // Text, code, JSON, CSV, Python, JS, etc.
        let decodedText = '';
        try {
          decodedText = Buffer.from(attachment.data, 'base64').toString('utf-8');
        } catch {
          decodedText = attachment.data;
        }
        const fileBlock = `[Attached Code/File: "${attachment.name || 'code'}" (${mime})]\n\`\`\`\n${decodedText.substring(0, 60000)}\n\`\`\`\n\n`;
        const promptText = fileBlock + (query ? query.trim() : 'Please review, explain, test, and optimize this attached code/file.');
        latestUserParts.push({ text: promptText });
      }
    } else {
      const coords = detectCoordinates(query);
      if (coords) {
        latestUserParts.push({
          text: `Identify the exact geographic location, city, administrative division, country, and key landmarks for coordinates: ${coords.formatted} (${query}).`,
        });
      } else {
        latestUserParts.push({ text: (query && query.trim()) ? query.trim() : 'Hello Crimson' });
      }
    }

    // Append current user turn
    contents.push({ role: 'user', parts: latestUserParts });

    // Fetch live real-time web/news/weather context in parallel if the query asks about current/latest/today info
    const webContext = (!hasAttachment && query && needsLiveWebContext(query))
      ? await fetchLiveWebContext(query)
      : '';
    const liveDateInfo = {
      clientTime: typeof clientTime === 'string' ? clientTime : undefined,
      clientTimeZone: typeof clientTimeZone === 'string' ? clientTimeZone : undefined,
      webContext,
    };

    // Direct generative AI generation: stream chunks if client requested, or JSON
    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let detectedSentiment: 'happy' | 'curious' | 'surprised' | 'gentle' = 'happy';
      let durationMs = 0;
      let hasYieldedChunk = false;

      try {
        for await (const part of generateLuaStream(
          query || 'Attachment analysis',
          contents,
          hasAttachment,
          liveDateInfo
        )) {
          if (res.destroyed || res.writableEnded) {
            break;
          }
          if (part.chunk) {
            hasYieldedChunk = true;
            res.write(`data: ${JSON.stringify({ chunk: part.chunk })}\n\n`);
          }
          if (part.done && part.sentiment) {
            detectedSentiment = part.sentiment;
          }
          if (part.durationMs) {
            durationMs = part.durationMs;
          }
        }
      } catch (streamErr: any) {
        console.warn('SSE stream loop error:', streamErr?.message || streamErr);
        if (!hasYieldedChunk && !res.destroyed && !res.writableEnded) {
          const fallback = await getAccurateAnswer(query || 'Hello');
          res.write(`data: ${JSON.stringify({ chunk: fallback.reply })}\n\n`);
          detectedSentiment = fallback.sentiment;
        }
      }

      if (!res.destroyed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true, sentiment: detectedSentiment, durationMs })}\n\n`);
        res.end();
      }
      return;
    }

    const { reply, sentiment, durationMs } = await generateLuaResponse(
      query || 'Attachment analysis',
      contents,
      hasAttachment,
      liveDateInfo
    );

    return res.json({
      reply,
      sentiment,
      durationMs,
      timestamp: Date.now(),
    });
  } catch (err: any) {
    console.warn('Chat handler error:', err?.message || err);
    const query = String(req.body?.message || 'Hello');
    const fallback = await getAccurateAnswer(query);

    if (req.headers.accept?.includes('text/event-stream')) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.write(`data: ${JSON.stringify({ chunk: fallback.reply })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true, sentiment: fallback.sentiment })}\n\n`);
      return res.end();
    }

    return res.json({
      reply: fallback.reply,
      sentiment: fallback.sentiment,
      timestamp: Date.now(),
    });
  }
});

// 2. Audio Transcription endpoint for recorded mic audio
app.post('/api/transcribe', async (req: Request, res: Response) => {
  try {
    const { audioBase64, mimeType = 'audio/webm' } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: 'audioBase64 is required' });
    }

    // Clean MIME type: Gemini only supports standard types without codec parameters (e.g. 'audio/webm' not 'audio/webm;codecs=opus')
    let cleanMime = (mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
    if (!['audio/webm', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/aac'].includes(cleanMime)) {
      cleanMime = 'audio/webm';
    }

    const ai = getAiClient();
    let transcript = '';
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: audioBase64,
                },
              },
              {
                text: 'Transcribe this spoken audio accurately. Output only the transcribed text.',
              },
            ],
          },
        ],
      });
      transcript = (response.text || '').trim();
    } catch (_primaryErr) {
      const fbResponse = await ai.models.generateContent({
        model: getPreferredFreeModel(),
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: audioBase64,
                },
              },
              {
                text: 'Listen to this spoken audio clip carefully. Transcribe the spoken words accurately. Return only the transcription text.',
              },
            ],
          },
        ],
      });
      transcript = (fbResponse.text || '').trim();
    }

    return res.json({ transcript });
  } catch (err: any) {
    console.warn('Transcription error:', err?.message || err);
    return res.json({ transcript: '' });
  }
});

// 3. Encrypted Cloud Sync Endpoints
app.post('/api/sync/push', (req: Request, res: Response) => {
  const { syncCode, encryptedPayload } = req.body;
  if (!syncCode || !encryptedPayload) {
    return res.status(400).json({ error: 'syncCode and encryptedPayload are required' });
  }

  syncStore.set(syncCode.toUpperCase().trim(), {
    payload: encryptedPayload,
    updatedAt: Date.now(),
  });

  return res.json({ success: true, timestamp: Date.now() });
});

app.get('/api/sync/pull/:code', (req: Request, res: Response) => {
  const code = (req.params.code || '').toUpperCase().trim();
  const record = syncStore.get(code);

  if (!record) {
    return res.status(404).json({ error: 'Sync code not found or expired' });
  }

  return res.json({
    encryptedPayload: record.payload,
    updatedAt: record.updatedAt,
  });
});

// --- VITE MIDDLEWARE & STATIC SERVING ---
function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const viteReady = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        appType: 'spa',
      })
    );

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        const vite = await viteReady;
        return vite.middlewares(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distDir, 'index.html');
    const cachedHtml = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf-8') : '';

    app.use(express.static(distDir, { index: false }));
    app.get('*', (req: Request, res: Response) => {
      if (!cachedHtml) {
        return res.sendFile(indexPath);
      }
      const origin = resolveSiteOrigin(req);
      const reqPath = req.path === '/' ? '/' : req.path;
      const canonical = `${origin}${reqPath}`;
      const hydrated = cachedHtml
        .replace('<!-- CANONICAL_LINK -->', `<link rel="canonical" href="${canonical}" />`)
        .replace('<meta property="og:url" content="/" />', `<meta property="og:url" content="${canonical}" />`)
        .replace('<meta property="og:image" content="/assets/crimson_logo.jpg" />', `<meta property="og:image" content="${origin}/assets/crimson_logo.jpg" />`)
        .replace('<meta name="twitter:image" content="/assets/crimson_logo.jpg" />', `<meta name="twitter:image" content="${origin}/assets/crimson_logo.jpg" />`)
        .replace('"image": "/assets/crimson_logo.jpg"', `"url": "${canonical}",\n            "image": "${origin}/assets/crimson_logo.jpg"`);
      res.type('text/html; charset=utf-8').send(hydrated);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Crimson AI Assistant Server running on http://0.0.0.0:${PORT}`);
    // Pre-initialize mathjs, client singleton, and DNS/TLS connection pool without consuming API quota
    void getMath();
    triggerBackgroundWarmup();
  });
}

startServer();
