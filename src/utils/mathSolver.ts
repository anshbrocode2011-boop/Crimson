import * as math from 'mathjs';

export interface MathSolution {
  query: string;
  expression: string;
  result: string;
  latex?: string;
  steps: string[];
  type: 'evaluation' | 'derivative' | 'simplification' | 'algebra' | 'matrix' | 'conversion';
  success: boolean;
  error?: string;
}

/**
 * Solve or evaluate a mathematical expression using mathjs.
 * Handles arithmetic, derivatives, algebraic simplification, matrices, and unit conversions.
 */
export function solveMathExpression(rawInput: string): MathSolution {
  const query = rawInput.trim();
  if (!query) {
    return {
      query,
      expression: '',
      result: '',
      steps: [],
      type: 'evaluation',
      success: false,
      error: 'Empty expression provided',
    };
  }

  // Check for derivative command: e.g. "derivative of x^2 + 3x with respect to x" or "d/dx(x^3)"
  const derivativeMatch = query.match(/(?:derivative\s+of|d\/d([a-z])\s*\(?|diff\s*\()([a-zA-Z0-9^*/+\-().\s]+)(?:\s+(?:with\s+respect\s+to|wrt)\s+([a-z]))?\)?/i);
  if (derivativeMatch) {
    const exprStr = (derivativeMatch[2] || derivativeMatch[1]).trim();
    const variable = derivativeMatch[3] || derivativeMatch[1] || 'x';

    try {
      const parsed = math.parse(exprStr);
      const derived = math.derivative(parsed, variable);
      const simplified = math.simplify(derived);
      const exprLatex = parsed.toTex();
      const resultLatex = simplified.toTex();

      return {
        query,
        expression: `\\frac{d}{d${variable}}\\left(${exprStr}\\right)`,
        result: simplified.toString(),
        latex: `\\frac{d}{d${variable}}\\left(${exprLatex}\\right) = ${resultLatex}`,
        steps: [
          `Original Function: $f(${variable}) = ${exprLatex}$`,
          `Applied Differentiation Rules with respect to $${variable}$`,
          `Raw Derivative: $${derived.toTex()}$`,
          `Simplified Result: $${resultLatex}$`,
        ],
        type: 'derivative',
        success: true,
      };
    } catch (err: any) {
      // Fall through to general evaluator
    }
  }

  // Check for simplification command: e.g. "simplify 2x + 3x - x"
  if (query.toLowerCase().startsWith('simplify ') || query.toLowerCase().startsWith('reduce ')) {
    const exprStr = query.replace(/^(simplify|reduce)\s+/i, '').trim();
    try {
      const parsed = math.parse(exprStr);
      const simplified = math.simplify(parsed);
      return {
        query,
        expression: exprStr,
        result: simplified.toString(),
        latex: `${parsed.toTex()} = ${simplified.toTex()}`,
        steps: [
          `Target Expression: $${parsed.toTex()}$`,
          `Grouped common terms and factored constants`,
          `Simplified Form: $${simplified.toTex()}$`,
        ],
        type: 'simplification',
        success: true,
      };
    } catch (err: any) {
      // Fall through
    }
  }

  // Clean mathematical input for evaluation
  let cleaned = query
    .replace(/^(what\s+is|calculate|evaluate|solve|compute)\s+/i, '')
    .replace(/[?=]/g, '')
    .replace(/\\times/g, '*')
    .replace(/\\div/g, '/')
    .replace(/\\cdot/g, '*')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .trim();

  // Try mathjs evaluation
  try {
    const parsed = math.parse(cleaned);
    const evaluated = math.evaluate(cleaned);

    let formattedResult = '';
    let latexResult = '';
    const inputLatex = parsed.toTex();

    if (evaluated !== undefined && evaluated !== null) {
      if (typeof evaluated === 'number') {
        formattedResult = Number.isInteger(evaluated)
          ? evaluated.toString()
          : parseFloat(evaluated.toFixed(8)).toString();
        latexResult = formattedResult;
      } else if (typeof evaluated === 'object' && 'isFraction' in evaluated) {
        formattedResult = `${evaluated.n}/${evaluated.d}`;
        latexResult = `\\frac{${evaluated.n}}{${evaluated.d}}`;
      } else if (typeof evaluated === 'object' && 'isMatrix' in evaluated) {
        formattedResult = JSON.stringify(evaluated.toArray());
        latexResult = math.parse(formattedResult).toTex();
      } else {
        formattedResult = String(evaluated);
        latexResult = formattedResult;
      }
    }

    return {
      query,
      expression: cleaned,
      result: formattedResult,
      latex: `${inputLatex} = ${latexResult}`,
      steps: [
        `Parsed Expression: $${inputLatex}$`,
        `Computed with Math.js Engine: $${latexResult}$`,
      ],
      type: 'evaluation',
      success: true,
    };
  } catch (err: any) {
    return {
      query,
      expression: cleaned,
      result: '',
      steps: [],
      type: 'evaluation',
      success: false,
      error: err?.message || 'Unable to evaluate mathematical expression',
    };
  }
}

/**
 * Quickly checks if a string contains common mathematical syntax or equations
 */
export function containsMathNotation(text: string): boolean {
  if (/\$\$[\s\S]+?\$\$/.test(text)) return true;
  if (/\\\[[\s\S]+?\\\]/.test(text)) return true;
  if (/\$[^$\n]+\$/.test(text)) return true;
  if (/\\\([^\n]+?\\\)/.test(text)) return true;
  if (/\b(?:sqrt|sin|cos|tan|log|lim|int|frac|sum)\b/i.test(text)) return true;
  return false;
}
