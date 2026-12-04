/* Parse math expressions into numeric functions without running JavaScript input. */
(() => {
  const functions = new Map([
    ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan],
    ['asin', Math.asin], ['acos', Math.acos], ['atan', Math.atan],
    ['atan2', Math.atan2], ['sinh', Math.sinh], ['cosh', Math.cosh], ['tanh', Math.tanh],
    ['exp', Math.exp], ['ln', Math.log], ['log', Math.log], ['log10', Math.log10],
    ['sqrt', Math.sqrt], ['abs', Math.abs], ['sign', Math.sign],
    ['min', Math.min], ['max', Math.max], ['pow', Math.pow],
  ]);
  const binaryFunctions = new Set(['atan2', 'min', 'max', 'pow']);
  const values = new Map([
    ['x', x => x], ['y', (x, y) => y], ['t', (x, y, t) => t],
    ['pi', () => Math.PI], ['e', () => Math.E],
  ]);
  const operations = {
    '+': (a, b) => a + b, '-': (a, b) => a - b,
    '*': (a, b) => a * b, '/': (a, b) => a / b, '^': (a, b) => a ** b,
  };
  const combine = (op, a, b) => (x, y, t) => operations[op](a(x, y, t), b(x, y, t));

  function compile(input, label, names) {
    const source = input.toLowerCase().replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi').replaceAll('**', '^').trim();
    const assignment = source.match(/^([a-zφψ]+)\s*(?:\(\s*x\s*,\s*y\s*(?:,\s*t\s*)?\))?\s*=\s*/);
    let formula = source;
    if (assignment) {
      if (!names.includes(assignment[1])) throw new Error(`Start with ${label} or enter the expression by itself.`);
      formula = source.slice(assignment[0].length);
    }
    if (!formula) throw new Error('Enter an expression.');
    if (formula.length > 256) throw new Error('Use at most 256 characters.');
    const tokens = [];
    const pattern = /\s+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z][a-z0-9]*|[()+\-*/^,]/gy;
    let offset = 0;
    while (offset < formula.length) {
      const match = pattern.exec(formula);
      if (!match) throw new Error(`Unexpected character “${formula[offset]}”.`);
      offset = pattern.lastIndex;
      if (match[0].trim()) tokens.push(match[0]);
    }
    if (tokens.length > 120) throw new Error('This expression has too many terms.');

    let cursor = 0;
    let dynamic = false;
    const peek = () => tokens[cursor];
    function take(token) {
      if (peek() !== token) return false;
      cursor++;
      return true;
    }
    function expect(token) {
      if (!take(token)) throw new Error(`Expected “${token}”.`);
    }

    function primary() {
      if (take('(')) {
        const enclosed = sum();
        expect(')');
        return enclosed;
      }
      const token = tokens[cursor++];
      if (!token) throw new Error('The expression ends early.');
      if (/^[\d.]/.test(token)) {
        const value = Number(token);
        if (!Number.isFinite(value)) throw new Error('A number is too large.');
        return () => value;
      }
      if (values.has(token)) {
        if (token === 't') dynamic = true;
        return values.get(token);
      }
      const fn = functions.get(token);
      if (!fn) throw new Error(`Unknown term “${token}”.`);
      expect('(');
      const a = sum();
      if (binaryFunctions.has(token)) {
        expect(',');
        const b = sum();
        expect(')');
        return (x, y, t) => fn(a(x, y, t), b(x, y, t));
      }
      expect(')');
      return (x, y, t) => fn(a(x, y, t));
    }

    function unary() {
      if (take('+')) return unary();
      if (take('-')) {
        const operand = unary();
        return (x, y, t) => -operand(x, y, t);
      }
      const base = primary();
      return take('^') ? combine('^', base, unary()) : base;
    }

    function product() {
      let left = unary();
      while (peek()) {
        if (take('*')) left = combine('*', left, unary());
        else if (take('/')) left = combine('/', left, unary());
        else if (peek() === '(' || /^[a-z]/.test(peek())) left = combine('*', left, unary());
        else break;
      }
      return left;
    }

    function sum() {
      let left = product();
      while (peek() === '+' || peek() === '-') left = combine(tokens[cursor++], left, product());
      return left;
    }

    const evaluate = sum();
    if (peek()) throw new Error(`Unexpected term “${peek()}”.`);
    return { evaluate, dynamic };
  }

  const modes = {
    velocity: { label: 'u', names: ['u'] },
    stream: { label: 'ψ', names: ['ψ', 'psi'] },
    potential: { label: 'φ', names: ['φ', 'phi'] },
  };

  function parseField(mode, first, second) {
    const { label, names } = modes[mode];
    function named(input, label, names) {
      try { return compile(input, label, names); }
      catch (error) { throw new Error(`${label}: ${error.message}`); }
    }
    const a = named(first, label, names);
    if (mode === 'velocity') {
      const b = named(second, 'v', ['v']);
      return {
        dynamic: a.dynamic || b.dynamic,
        velocity(x, y, t, out) {
          out[0] = a.evaluate(x, y, t);
          out[1] = b.evaluate(x, y, t);
        },
      };
    }

    const f = a.evaluate;
    const step = 1e-4;
    return {
      dynamic: a.dynamic,
      velocity(x, y, t, out) {
        if (!Number.isFinite(f(x, y, t))) {
          out[0] = out[1] = NaN;
          return;
        }
        const dx = (f(x + step, y, t) - f(x - step, y, t)) / (2 * step);
        const dy = (f(x, y + step, t) - f(x, y - step, t)) / (2 * step);
        out[0] = mode === 'stream' ? dy : dx;
        out[1] = mode === 'stream' ? -dx : dy;
      },
    };
  }

  globalThis.FlowEquations = { parseField };
})();
