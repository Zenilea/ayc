import type { ContentQualityFinding } from './content-quality-config';
import { mcqs } from './mcq-shared';
import { splitMathSegments } from './math-segments';
import type { Question } from './schema';

type ArithmeticCheck = {
  equalitiesChecked: number;
  findings: ContentQualityFinding[];
};

type Token = { kind: 'number' | 'operator' | 'name'; value: string };

function normalizeCommands(source: string): string {
  return source
    .replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/gu, '($1)/($2)')
    .replace(/\\sqrt\s*\{([^{}]+)\}/gu, 'sqrt($1)')
    .replace(/\\pi\b|π/gu, 'pi')
    .replace(/\\times|×|·/gu, '*')
    .replace(/\\div|÷/gu, '/')
    .replace(/\\,/gu, ' ')
    .replace(/\\%/gu, '%')
    .replace(/\{,\}/gu, '')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/gu, '')
    .replace(/[−–]/gu, '-')
    .replace(/\^\{([^{}]+)\}/gu, '^($1)');
}

function tokenize(source: string): Token[] | undefined {
  const tokens: Token[] = [];
  const pattern = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|([A-Za-z]+)|(.))/gy;
  let cursor = 0;
  while (cursor < source.length) {
    pattern.lastIndex = cursor;
    const match = pattern.exec(source);
    if (!match) return undefined;
    cursor = pattern.lastIndex;
    const [, number, name, other] = match;
    if (number) tokens.push({ kind: 'number', value: number });
    else if (name) tokens.push({ kind: 'name', value: name.toLowerCase() });
    else if (other && '+-*/^()%'.includes(other)) {
      tokens.push({ kind: 'operator', value: other });
    } else return undefined;
  }
  return tokens;
}

class ArithmeticParser {
  private index = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): number | undefined {
    const result = this.sum();
    return this.index === this.tokens.length && Number.isFinite(result)
      ? result
      : undefined;
  }

  private sum(): number | undefined {
    let value = this.product();
    while (value !== undefined && ['+', '-'].includes(this.peek() ?? '')) {
      const operator = this.take();
      const right = this.product();
      if (right === undefined) return undefined;
      value = operator === '+' ? value + right : value - right;
    }
    return value;
  }

  private product(): number | undefined {
    let value = this.power();
    while (value !== undefined && ['*', '/'].includes(this.peek() ?? '')) {
      const operator = this.take();
      const right = this.power();
      if (right === undefined || (operator === '/' && right === 0))
        return undefined;
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  }

  private power(): number | undefined {
    const base = this.unary();
    if (base === undefined || this.peek() !== '^') return base;
    this.take();
    const exponent = this.power();
    return exponent === undefined ? undefined : base ** exponent;
  }

  private unary(): number | undefined {
    if (this.peek() === '+') {
      this.take();
      return this.unary();
    }
    if (this.peek() === '-') {
      this.take();
      const value = this.unary();
      return value === undefined ? undefined : -value;
    }
    return this.atom();
  }

  private atom(): number | undefined {
    const token = this.tokens[this.index];
    if (!token) return undefined;
    if (token.kind === 'number') {
      this.index++;
      let value = Number(token.value);
      if (this.peek() === '%') {
        this.take();
        value /= 100;
      }
      return value;
    }
    if (token.kind === 'name') {
      if (token.value !== 'pi' && token.value !== 'sqrt') return undefined;
      this.index++;
      if (token.value === 'pi') return Math.PI;
      if (this.take() !== '(') return undefined;
      const value = this.sum();
      if (value === undefined || this.take() !== ')' || value < 0)
        return undefined;
      return Math.sqrt(value);
    }
    if (token.value === '(') {
      this.index++;
      const value = this.sum();
      return value !== undefined && this.take() === ')' ? value : undefined;
    }
    return undefined;
  }

  private peek(): string | undefined {
    return this.tokens[this.index]?.value;
  }

  private take(): string | undefined {
    return this.tokens[this.index++]?.value;
  }
}

function evaluate(expression: string): number | undefined {
  const tokens = tokenize(normalizeCommands(expression));
  return tokens ? new ArithmeticParser(tokens).parse() : undefined;
}

function roundingTolerance(text: string): number {
  const match = text.match(/(?:^|[^\d.])(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/iu);
  if (!match) return Number.POSITIVE_INFINITY;
  const decimals = match[2]?.length ?? 0;
  const exponent = Number(match[3] ?? 0);
  return 0.5 * 10 ** (exponent - decimals);
}

function isExpressionCharacter(character: string): boolean {
  return (
    /[\dA-Za-zπ()._,.%+*/^'\\\-\s]/u.test(character) ||
    character === '[' ||
    character === ']'
  );
}

function expressionsAroundEquals(source: string): [string, string][] {
  const normalized = normalizeCommands(source);
  const pairs: [string, string][] = [];
  for (let index = 0; index < normalized.length; index++) {
    if (normalized[index] !== '=' || normalized[index + 1] === '=') continue;
    let start = index - 1;
    while (start >= 0 && isExpressionCharacter(normalized[start]!)) start--;
    let end = index + 1;
    while (end < normalized.length && isExpressionCharacter(normalized[end]!))
      end++;
    pairs.push([
      normalized.slice(start + 1, index).trim(),
      normalized.slice(index + 1, end).trim(),
    ]);
  }
  return pairs;
}

function arithmeticEqualities(text: string): [string, string][] {
  const segments = splitMathSegments(text).segments;
  return segments.flatMap((segment) => expressionsAroundEquals(segment.text));
}

function terminalMathEquality(
  rationale: string,
): { expression: string; value: number } | undefined {
  const segments = splitMathSegments(rationale).segments;
  let mathIndex = -1;
  for (let index = segments.length - 1; index >= 0; index--) {
    if (segments[index]?.kind === 'math') {
      mathIndex = index;
      break;
    }
  }
  if (mathIndex < 0) return undefined;
  const trailingText = segments
    .slice(mathIndex + 1)
    .map((segment) => segment.text)
    .join('')
    .trim();
  if (trailingText && !/^(?:[A-Za-z°%]+)?[.!?]*$/u.test(trailingText))
    return undefined;
  const math = segments[mathIndex];
  if (!math || math.kind !== 'math') return undefined;
  const pair = expressionsAroundEquals(math.text).at(-1);
  if (!pair || evaluate(pair[0]) === undefined) return undefined;
  const value = evaluate(pair[1]);
  return value === undefined ? undefined : { expression: pair[1], value };
}

function singleNumericOption(
  text: string,
): { value: number; raw: string } | undefined {
  const match = text
    .trim()
    .match(/^\$?([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(?:[A-Za-z%°]+)?\$?$/u);
  if (!match?.[1]) return undefined;
  const value = evaluate(match[1]);
  return value === undefined ? undefined : { value, raw: match[1] };
}

/** Check pure numeric equalities in rationales and correct numeric answers. */
export function checkArithmeticRationales(
  course: string,
  questions: Question[],
): ArithmeticCheck {
  let equalitiesChecked = 0;
  const findings: ContentQualityFinding[] = [];
  for (const question of mcqs(questions)) {
    let mismatch: string | undefined;
    for (const option of question.options) {
      for (const [left, right] of arithmeticEqualities(option.rationale)) {
        const leftValue = evaluate(left);
        const rightValue = evaluate(right);
        if (leftValue === undefined || rightValue === undefined) continue;
        equalitiesChecked++;
        if (Math.abs(leftValue - rightValue) > roundingTolerance(right)) {
          mismatch ??= `${left} = ${right}`;
        }
      }
    }
    const correct = question.options.find(
      (option) => option.key === question.answer,
    );
    const numericOption = correct && singleNumericOption(correct.text);
    if (correct && numericOption) {
      const last = terminalMathEquality(correct.rationale);
      const resultText = last?.expression;
      const resultValue = last?.value;
      if (
        resultText !== undefined &&
        resultValue !== undefined &&
        Math.abs(resultValue - numericOption.value) >
          Math.max(
            roundingTolerance(resultText),
            roundingTolerance(numericOption.raw),
          )
      ) {
        mismatch ??= `last result ${resultText} does not match answer ${correct.text}`;
      }
    }
    if (mismatch) {
      findings.push({
        rule: 'rationale-arithmetic',
        course,
        questionId: question.id,
        message: `numeric rationale check failed: ${mismatch}`,
      });
    }
  }
  return { equalitiesChecked, findings };
}
