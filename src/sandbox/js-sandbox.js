/**
 * Safe Zero-Eval JavaScript Sandbox Interpreter (Powered by Acorn AST)
 * Runs inside Cloudflare Workers free-tier without eval() or new Function().
 * Supports:
 * - Both top-level async scripts (with top-level await & return) and `export default async function(ctx)`
 * - Synchronous callbacks inside Array.map/filter/reduce/sort/String.replace alongside async/await
 * - Instruction budget & wall-clock deadline protection against infinite loops
 * - Prototype pollution & constructor escape blocking
 */

import * as acorn from 'acorn';
import { validateHttpUrl } from '../modules/http.js';

const FORBIDDEN_PROPS = new Set(['__proto__', 'constructor', 'prototype']);

function parseCodeAst(code) {
  const isModuleMode = /\bexport\s+default\b/.test(code);
  try {
    if (isModuleMode) {
      return {
        ast: acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }),
        isModuleMode: true
      };
    }
    const wrapped = `async function __sandbox_entry__() {\n${code}\n}`;
    const program = acorn.parse(wrapped, { ecmaVersion: 'latest', sourceType: 'script' });
    return {
      ast: program.body[0].body,
      isModuleMode: false
    };
  } catch (err) {
    const lineInfo = err.loc ? ` (line ${isModuleMode ? err.loc.line : Math.max(1, err.loc.line - 1)}, col ${err.loc.column})` : '';
    throw new SandboxError(`SyntaxError${lineInfo}: ${err.message}`);
  }
}

export function validateJsSyntax(code) {
  if (typeof code !== 'string' || !code.trim()) {
    return { valid: false, error: 'JS 脚本内容不可为空' };
  }
  try {
    parseCodeAst(code);
    return { valid: true };
  } catch (err) {
    return { valid: false, error: err.message };
  }
}

function createSafeObject() {
  return {
    keys: Object.keys,
    values: Object.values,
    entries: Object.entries,
    assign: (target, ...sources) => {
      if (target && typeof target === 'object') {
        for (const src of sources) {
          if (!src || typeof src !== 'object') continue;
          for (const [k, v] of Object.entries(src)) {
            if (!FORBIDDEN_PROPS.has(k)) target[k] = v;
          }
        }
      }
      return target;
    },
    fromEntries: (iter) => {
      const out = {};
      for (const [k, v] of iter) {
        if (!FORBIDDEN_PROPS.has(String(k))) out[k] = v;
      }
      return out;
    },
    hasOwn: Object.hasOwn,
    is: Object.is,
    freeze: Object.freeze,
    isFrozen: Object.isFrozen,
    create: (proto) => (proto === null ? Object.create(null) : {}),
    getOwnPropertyNames: (obj) => Object.getOwnPropertyNames(obj).filter(k => !FORBIDDEN_PROPS.has(k)),
    getOwnPropertyDescriptor: (obj, prop) => {
      const key = normalizePropKey(prop);
      return Object.getOwnPropertyDescriptor(obj, key);
    },
    getPrototypeOf: () => {
      throw new SandboxError('SecurityError: Object.getPrototypeOf is forbidden in sandbox');
    },
    setPrototypeOf: () => {
      throw new SandboxError('SecurityError: Object.setPrototypeOf is forbidden in sandbox');
    },
    defineProperty: (obj, prop, desc) => {
      const key = normalizePropKey(prop);
      return Object.defineProperty(obj, key, desc);
    }
  };
}

class ReturnSignal {
  constructor(value) { this.value = value; }
}
class BreakSignal {
  constructor(label = null) { this.label = label; }
}
class ContinueSignal {
  constructor(label = null) { this.label = label; }
}

class SandboxError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SandboxError';
  }
}

class Scope {
  constructor(parent = null, isFunctionScope = false) {
    this.parent = parent;
    this.isFunctionScope = isFunctionScope;
    this.vars = new Map();
  }

  getFunctionScope() {
    let cur = this;
    while (cur && !cur.isFunctionScope && cur.parent) {
      cur = cur.parent;
    }
    return cur;
  }

  declare(name, value, kind = 'let') {
    const target = kind === 'var' ? this.getFunctionScope() : this;
    target.vars.set(name, { kind, value });
  }

  hasOwn(name) {
    return this.vars.has(name);
  }

  get(name) {
    let cur = this;
    while (cur) {
      if (cur.vars.has(name)) {
        return cur.vars.get(name).value;
      }
      cur = cur.parent;
    }
    throw new SandboxError(`ReferenceError: "${name}" is not defined`);
  }

  set(name, value) {
    let cur = this;
    while (cur) {
      if (cur.vars.has(name)) {
        const entry = cur.vars.get(name);
        if (entry.kind === 'const') {
          throw new SandboxError(`TypeError: Assignment to constant variable "${name}"`);
        }
        entry.value = value;
        return value;
      }
      cur = cur.parent;
    }
    throw new SandboxError(`ReferenceError: "${name}" is not defined`);
  }
}

function assertSafeProperty(prop) {
  if (typeof prop !== 'symbol' && FORBIDDEN_PROPS.has(String(prop))) {
    throw new SandboxError(`SecurityError: Access to "${String(prop)}" is forbidden in sandbox`);
  }
}

function normalizePropKey(prop) {
  const key = typeof prop === 'symbol' ? prop : String(prop);
  assertSafeProperty(key);
  return key;
}

function getMemberValue(obj, prop) {
  if (obj === null || obj === undefined) {
    throw new SandboxError(`TypeError: Cannot read properties of ${obj} (reading '${String(prop)}')`);
  }
  const key = normalizePropKey(prop);
  const val = obj[key];
  return typeof val === 'function' ? val : val;
}

function setMemberValue(obj, prop, value) {
  if (obj === null || obj === undefined) {
    throw new SandboxError(`TypeError: Cannot set properties of ${obj} (setting '${String(prop)}')`);
  }
  const key = normalizePropKey(prop);
  obj[key] = value;
  return value;
}

function applyBinaryOp(op, l, r) {
  switch (op) {
    case '+': return l + r;
    case '-': return l - r;
    case '*': return l * r;
    case '/': return l / r;
    case '%': return l % r;
    case '**': return l ** r;
    case '==': return l == r;
    case '!=': return l != r;
    case '===': return l === r;
    case '!==': return l !== r;
    case '<': return l < r;
    case '<=': return l <= r;
    case '>': return l > r;
    case '>=': return l >= r;
    case '<<': return l << r;
    case '>>': return l >> r;
    case '>>>': return l >>> r;
    case '&': return l & r;
    case '|': return l | r;
    case '^': return l ^ r;
    case 'in': return l in r;
    case 'instanceof': return l instanceof r;
    default: throw new SandboxError(`Unsupported binary operator "${op}"`);
  }
}

function applyAssignOp(op, current, right) {
  switch (op) {
    case '=': return right;
    case '+=': return current + right;
    case '-=': return current - right;
    case '*=': return current * right;
    case '/=': return current / right;
    case '%=': return current % right;
    case '**=': return current ** right;
    case '<<=': return current << right;
    case '>>=': return current >> right;
    case '>>>=': return current >>> right;
    case '&=': return current & right;
    case '|=': return current | right;
    case '^=': return current ^ right;
    default: throw new SandboxError(`Unsupported assignment operator "${op}"`);
  }
}

function createAllowedConstructors() {
  return new Map([
    [URL, URL],
    [URLSearchParams, URLSearchParams],
    [Headers, Headers],
    [Date, Date],
    [RegExp, RegExp],
    [Map, Map],
    [Set, Set],
    [TextEncoder, TextEncoder],
    [TextDecoder, TextDecoder],
    [Uint8Array, Uint8Array],
    [Array, Array],
    [Object, Object],
    [Error, Error],
    [TypeError, TypeError],
    [Promise, Promise],
    [AbortController, AbortController]
  ]);
}

export async function runSandboxedJs(code, context = {}, options = {}) {
  if (typeof code !== 'string' || !code.trim()) {
    throw new SandboxError('JS script content is empty');
  }

  const maxOps = options.maxOps || 200000;
  const timeoutMs = options.timeoutMs || 25000;
  const deadline = Date.now() + timeoutMs;
  const abortController = new AbortController();
  let ops = 0;

  function tick() {
    ops += 1;
    if (ops > maxOps) {
      throw new SandboxError(`Execution halted: exceeded max operation budget (${maxOps})`);
    }
    if ((ops & 255) === 0 && Date.now() > deadline) {
      throw new SandboxError(`Execution timed out after ${timeoutMs}ms`);
    }
  }

  const allowedConstructors = createAllowedConstructors();
  const rawFetch = typeof context.fetch === 'function' ? context.fetch : globalThis.fetch.bind(globalThis);
  const safeFetch = (url, init = {}) => {
    const validatedUrl = validateHttpUrl(String(url));
    const remaining = Math.max(1000, deadline - Date.now());
    const signal = init.signal
      ? AbortSignal.any([init.signal, abortController.signal])
      : AbortSignal.any([AbortSignal.timeout(remaining), abortController.signal]);
    return rawFetch(validatedUrl, {
      ...init,
      signal
    });
  };
  const safeObject = createSafeObject();
  const safeContext = { ...context, fetch: safeFetch };

  // Build root lexical scope; security wrappers placed AFTER ...context so they cannot be overridden
  const rootScope = new Scope(null, true);
  const builtins = {
    ...safeContext,
    JSON,
    Math,
    Object: safeObject,
    Array,
    String,
    Number,
    Boolean,
    Date,
    RegExp,
    URL,
    URLSearchParams,
    Headers,
    Map,
    Set,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    Error,
    TypeError,
    Promise,
    AbortController,
    AbortSignal,
    btoa,
    atob,
    encodeURIComponent,
    decodeURIComponent,
    encodeURI,
    decodeURI,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    undefined,
    NaN,
    Infinity,
    crypto: globalThis.crypto,
    fetch: safeFetch,
    ctx: safeContext
  };

  for (const [k, v] of Object.entries(builtins)) {
    rootScope.declare(k, v, 'const');
  }

  const parsedModule = parseCodeAst(code);
  const ast = parsedModule.ast;
  const isModuleMode = parsedModule.isModuleMode;
  let defaultExportValue;

  // --- Pattern Binding Helpers (sync & async defaults) ---
  function bindPatternSync(pattern, value, scope, kind) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'Identifier':
        scope.declare(pattern.name, value, kind);
        return;
      case 'AssignmentPattern': {
        const finalVal = value === undefined ? evalSync(pattern.right, scope) : value;
        bindPatternSync(pattern.left, finalVal, scope, kind);
        return;
      }
      case 'ObjectPattern': {
        if (value === null || value === undefined) {
          throw new SandboxError('TypeError: Cannot destructure undefined or null');
        }
        const usedKeys = new Set();
        for (const prop of pattern.properties) {
          if (prop.type === 'RestElement') {
            const restObj = {};
            for (const k of Object.keys(value)) {
              if (!usedKeys.has(k) && !FORBIDDEN_PROPS.has(k)) restObj[k] = value[k];
            }
            bindPatternSync(prop.argument, restObj, scope, kind);
          } else {
            const key = normalizePropKey(prop.computed ? evalSync(prop.key, scope) : (prop.key.name ?? prop.key.value));
            usedKeys.add(typeof key === 'symbol' ? key : String(key));
            bindPatternSync(prop.value, getMemberValue(value, key), scope, kind);
          }
        }
        return;
      }
      case 'ArrayPattern': {
        const arr = Array.from(value || []);
        for (let i = 0; i < pattern.elements.length; i++) {
          const elem = pattern.elements[i];
          if (!elem) continue;
          if (elem.type === 'RestElement') {
            bindPatternSync(elem.argument, arr.slice(i), scope, kind);
            break;
          }
          bindPatternSync(elem, arr[i], scope, kind);
        }
        return;
      }
      default:
        throw new SandboxError(`Unsupported binding pattern: ${pattern.type}`);
    }
  }

  async function bindPatternAsync(pattern, value, scope, kind) {
    if (!pattern) return;
    switch (pattern.type) {
      case 'Identifier':
        scope.declare(pattern.name, value, kind);
        return;
      case 'AssignmentPattern': {
        const finalVal = value === undefined ? await evalAsync(pattern.right, scope) : value;
        await bindPatternAsync(pattern.left, finalVal, scope, kind);
        return;
      }
      case 'ObjectPattern': {
        if (value === null || value === undefined) {
          throw new SandboxError('TypeError: Cannot destructure undefined or null');
        }
        const usedKeys = new Set();
        for (const prop of pattern.properties) {
          if (prop.type === 'RestElement') {
            const restObj = {};
            for (const k of Object.keys(value)) {
              if (!usedKeys.has(k) && !FORBIDDEN_PROPS.has(k)) restObj[k] = value[k];
            }
            await bindPatternAsync(prop.argument, restObj, scope, kind);
          } else {
            const key = normalizePropKey(prop.computed ? await evalAsync(prop.key, scope) : (prop.key.name ?? prop.key.value));
            usedKeys.add(typeof key === 'symbol' ? key : String(key));
            await bindPatternAsync(prop.value, getMemberValue(value, key), scope, kind);
          }
        }
        return;
      }
      case 'ArrayPattern': {
        const arr = Array.from(value || []);
        for (let i = 0; i < pattern.elements.length; i++) {
          const elem = pattern.elements[i];
          if (!elem) continue;
          if (elem.type === 'RestElement') {
            await bindPatternAsync(elem.argument, arr.slice(i), scope, kind);
            break;
          }
          await bindPatternAsync(elem, arr[i], scope, kind);
        }
        return;
      }
      default:
        throw new SandboxError(`Unsupported binding pattern: ${pattern.type}`);
    }
  }

  function assignPatternSync(pattern, value, scope) {
    if (pattern.type === 'Identifier') {
      return scope.set(pattern.name, value);
    }
    if (pattern.type === 'MemberExpression') {
      const obj = evalSync(pattern.object, scope);
      const prop = pattern.computed ? evalSync(pattern.property, scope) : pattern.property.name;
      return setMemberValue(obj, prop, value);
    }
    if (pattern.type === 'ArrayPattern') {
      const arr = Array.from(value || []);
      for (let i = 0; i < pattern.elements.length; i++) {
        const el = pattern.elements[i];
        if (!el) continue;
        if (el.type === 'RestElement') {
          assignPatternSync(el.argument, arr.slice(i), scope);
          break;
        }
        assignPatternSync(el, arr[i], scope);
      }
      return value;
    }
    if (pattern.type === 'ObjectPattern') {
      if (value === null || value === undefined) {
        throw new SandboxError('TypeError: Cannot destructure undefined or null');
      }
      for (const prop of pattern.properties) {
        if (prop.type === 'Property') {
          const key = prop.computed ? evalSync(prop.key, scope) : (prop.key.name ?? prop.key.value);
          assignPatternSync(prop.value, getMemberValue(value, key), scope);
        }
      }
      return value;
    }
    throw new SandboxError(`Unsupported assignment target: ${pattern.type}`);
  }

  async function assignPatternAsync(pattern, value, scope) {
    if (pattern.type === 'Identifier') {
      return scope.set(pattern.name, value);
    }
    if (pattern.type === 'MemberExpression') {
      const obj = await evalAsync(pattern.object, scope);
      const prop = pattern.computed ? await evalAsync(pattern.property, scope) : pattern.property.name;
      return setMemberValue(obj, prop, value);
    }
    if (pattern.type === 'ArrayPattern') {
      const arr = Array.from(value || []);
      for (let i = 0; i < pattern.elements.length; i++) {
        const el = pattern.elements[i];
        if (!el) continue;
        if (el.type === 'RestElement') {
          await assignPatternAsync(el.argument, arr.slice(i), scope);
          break;
        }
        await assignPatternAsync(el, arr[i], scope);
      }
      return value;
    }
    if (pattern.type === 'ObjectPattern') {
      if (value === null || value === undefined) {
        throw new SandboxError('TypeError: Cannot destructure undefined or null');
      }
      for (const prop of pattern.properties) {
        if (prop.type === 'Property') {
          const key = prop.computed ? await evalAsync(prop.key, scope) : (prop.key.name ?? prop.key.value);
          await assignPatternAsync(prop.value, getMemberValue(value, key), scope);
        }
      }
      return value;
    }
    throw new SandboxError(`Unsupported assignment target: ${pattern.type}`);
  }

  function createFunctionWrapper(fnNode, closureScope) {
    if (fnNode.async) {
      const asyncFn = async function (...args) {
        const fnScope = new Scope(closureScope, true);
        if (fnNode.type !== 'ArrowFunctionExpression') {
          fnScope.declare('this', this, 'const');
        }
        if (fnNode.id) {
          fnScope.declare(fnNode.id.name, asyncFn, 'const');
        }
        for (let i = 0; i < fnNode.params.length; i++) {
          const p = fnNode.params[i];
          if (p.type === 'RestElement') {
            await bindPatternAsync(p.argument, args.slice(i), fnScope, 'let');
            break;
          }
          await bindPatternAsync(p, args[i], fnScope, 'let');
        }
        if (fnNode.expression) {
          return await evalAsync(fnNode.body, fnScope);
        }
        const sig = await evalBlockAsync(fnNode.body.body, fnScope);
        if (sig instanceof ReturnSignal) return sig.value;
        return undefined;
      };
      return asyncFn;
    }

    const syncFn = function (...args) {
      const fnScope = new Scope(closureScope, true);
      if (fnNode.type !== 'ArrowFunctionExpression') {
        fnScope.declare('this', this, 'const');
      }
      if (fnNode.id) {
        fnScope.declare(fnNode.id.name, syncFn, 'const');
      }
      for (let i = 0; i < fnNode.params.length; i++) {
        const p = fnNode.params[i];
        if (p.type === 'RestElement') {
          bindPatternSync(p.argument, args.slice(i), fnScope, 'let');
          break;
        }
        bindPatternSync(p, args[i], fnScope, 'let');
      }
      if (fnNode.expression) {
        return evalSync(fnNode.body, fnScope);
      }
      const sig = evalBlockSync(fnNode.body.body, fnScope);
      if (sig instanceof ReturnSignal) return sig.value;
      return undefined;
    };
    return syncFn;
  }

  function hoistDeclarations(stmts, scope) {
    for (const stmt of stmts) {
      if (stmt.type === 'FunctionDeclaration' && stmt.id) {
        scope.declare(stmt.id.name, createFunctionWrapper(stmt, scope), 'var');
      }
    }
  }

  // --- Synchronous Evaluator (used by sync functions, callbacks like .map/.filter/.sort) ---
  function evalBlockSync(stmts, scope) {
    hoistDeclarations(stmts, scope);
    for (const stmt of stmts) {
      const res = evalSync(stmt, scope);
      if (res instanceof ReturnSignal || res instanceof BreakSignal || res instanceof ContinueSignal) {
        return res;
      }
    }
    return undefined;
  }

  function evalSync(node, scope) {
    if (!node) return undefined;
    tick();

    switch (node.type) {
      case 'EmptyStatement':
        return undefined;
      case 'BlockStatement':
        return evalBlockSync(node.body, new Scope(scope, false));
      case 'ExpressionStatement':
        return evalSync(node.expression, scope);
      case 'ReturnStatement':
        return new ReturnSignal(node.argument ? evalSync(node.argument, scope) : undefined);
      case 'BreakStatement':
        return new BreakSignal(node.label ? node.label.name : null);
      case 'ContinueStatement':
        return new ContinueSignal(node.label ? node.label.name : null);
      case 'ThrowStatement':
        throw evalSync(node.argument, scope);

      case 'VariableDeclaration': {
        for (const decl of node.declarations) {
          const val = decl.init ? evalSync(decl.init, scope) : undefined;
          bindPatternSync(decl.id, val, scope, node.kind);
        }
        return undefined;
      }
      case 'FunctionDeclaration':
        return undefined; // hoisted

      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        return createFunctionWrapper(node, scope);

      case 'IfStatement': {
        if (evalSync(node.test, scope)) {
          return evalSync(node.consequent, scope);
        } else if (node.alternate) {
          return evalSync(node.alternate, scope);
        }
        return undefined;
      }

      case 'ConditionalExpression':
        return evalSync(node.test, scope) ? evalSync(node.consequent, scope) : evalSync(node.alternate, scope);

      case 'WhileStatement': {
        while (evalSync(node.test, scope)) {
          const sig = evalSync(node.body, scope);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
        }
        return undefined;
      }

      case 'DoWhileStatement': {
        do {
          const sig = evalSync(node.body, scope);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
        } while (evalSync(node.test, scope));
        return undefined;
      }

      case 'ForStatement': {
        const loopScope = new Scope(scope, false);
        if (node.init) evalSync(node.init, loopScope);
        while (!node.test || evalSync(node.test, loopScope)) {
          const sig = evalSync(node.body, new Scope(loopScope, false));
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
          if (node.update) evalSync(node.update, loopScope);
        }
        return undefined;
      }

      case 'ForOfStatement': {
        const iterable = evalSync(node.right, scope);
        for (const item of iterable) {
          const iterScope = new Scope(scope, false);
          if (node.left.type === 'VariableDeclaration') {
            bindPatternSync(node.left.declarations[0].id, item, iterScope, node.left.kind);
          } else {
            assignPatternSync(node.left, item, iterScope);
          }
          const sig = evalSync(node.body, iterScope);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
        }
        return undefined;
      }

      case 'ForInStatement': {
        const obj = evalSync(node.right, scope);
        for (const key in obj) {
          if (FORBIDDEN_PROPS.has(key)) continue;
          const iterScope = new Scope(scope, false);
          if (node.left.type === 'VariableDeclaration') {
            bindPatternSync(node.left.declarations[0].id, key, iterScope, node.left.kind);
          } else {
            assignPatternSync(node.left, key, iterScope);
          }
          const sig = evalSync(node.body, iterScope);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
        }
        return undefined;
      }

      case 'SwitchStatement': {
        const disc = evalSync(node.discriminant, scope);
        const switchScope = new Scope(scope, false);
        let matched = false;
        let defaultCase = null;
        for (const c of node.cases) {
          if (!c.test) {
            defaultCase = c;
            continue;
          }
          if (!matched && evalSync(c.test, switchScope) === disc) matched = true;
          if (matched) {
            const sig = evalBlockSync(c.consequent, switchScope);
            if (sig instanceof BreakSignal) return undefined;
            if (sig instanceof ReturnSignal || sig instanceof ContinueSignal) return sig;
          }
        }
        if (!matched && defaultCase) {
          const sig = evalBlockSync(defaultCase.consequent, switchScope);
          if (sig instanceof BreakSignal) return undefined;
          if (sig instanceof ReturnSignal || sig instanceof ContinueSignal) return sig;
        }
        return undefined;
      }

      case 'TryStatement': {
        let pendingResult;
        let hasPendingError = false;
        let pendingError;
        try {
          pendingResult = evalSync(node.block, scope);
        } catch (err) {
          if (node.handler) {
            const catchScope = new Scope(scope, false);
            if (node.handler.param) {
              bindPatternSync(node.handler.param, err, catchScope, 'let');
            }
            try {
              pendingResult = evalBlockSync(node.handler.body.body, catchScope);
            } catch (catchErr) {
              hasPendingError = true;
              pendingError = catchErr;
            }
          } else {
            hasPendingError = true;
            pendingError = err;
          }
        }
        if (node.finalizer) {
          const finRes = evalSync(node.finalizer, scope);
          if (finRes instanceof ReturnSignal || finRes instanceof BreakSignal || finRes instanceof ContinueSignal) {
            return finRes;
          }
        }
        if (hasPendingError) throw pendingError;
        return pendingResult;
      }

      case 'Identifier':
        return scope.get(node.name);
      case 'ThisExpression':
        return scope.hasOwn('this') ? scope.get('this') : undefined;
      case 'Literal':
        return node.regex ? new RegExp(node.regex.pattern, node.regex.flags) : node.value;

      case 'TemplateLiteral': {
        let out = '';
        for (let i = 0; i < node.quasis.length; i++) {
          out += node.quasis[i].value.cooked ?? node.quasis[i].value.raw;
          if (i < node.expressions.length) {
            out += String(evalSync(node.expressions[i], scope));
          }
        }
        return out;
      }

      case 'ArrayExpression': {
        const out = [];
        for (const el of node.elements) {
          if (!el) out.push(undefined);
          else if (el.type === 'SpreadElement') out.push(...evalSync(el.argument, scope));
          else out.push(evalSync(el, scope));
        }
        return out;
      }

      case 'ObjectExpression': {
        const obj = {};
        for (const prop of node.properties) {
          if (prop.type === 'SpreadElement') {
            const src = evalSync(prop.argument, scope);
            if (src && typeof src === 'object') {
              for (const [k, v] of Object.entries(src)) {
                if (!FORBIDDEN_PROPS.has(k)) obj[k] = v;
              }
            }
          } else {
            const key = normalizePropKey(prop.computed ? evalSync(prop.key, scope) : (prop.key.name ?? prop.key.value));
            obj[key] = evalSync(prop.value, scope);
          }
        }
        return obj;
      }

      case 'SequenceExpression': {
        let val;
        for (const ex of node.expressions) val = evalSync(ex, scope);
        return val;
      }

      case 'UnaryExpression': {
        if (node.operator === 'typeof') {
          if (node.argument.type === 'Identifier') {
            try { return typeof scope.get(node.argument.name); } catch { return 'undefined'; }
          }
          return typeof evalSync(node.argument, scope);
        }
        if (node.operator === 'delete') {
          if (node.argument.type === 'MemberExpression') {
            const obj = evalSync(node.argument.object, scope);
            const prop = node.argument.computed
              ? evalSync(node.argument.property, scope)
              : node.argument.property.name;
            const key = normalizePropKey(prop);
            return delete obj[key];
          }
          return true;
        }
        const arg = evalSync(node.argument, scope);
        switch (node.operator) {
          case '!': return !arg;
          case '-': return -arg;
          case '+': return +arg;
          case '~': return ~arg;
          case 'void': return undefined;
          default: throw new SandboxError(`Unsupported unary operator "${node.operator}"`);
        }
      }

      case 'UpdateExpression': {
        const delta = node.operator === '++' ? 1 : -1;
        if (node.argument.type === 'Identifier') {
          const cur = Number(scope.get(node.argument.name));
          const next = cur + delta;
          scope.set(node.argument.name, next);
          return node.prefix ? next : cur;
        }
        if (node.argument.type === 'MemberExpression') {
          const obj = evalSync(node.argument.object, scope);
          const prop = node.argument.computed
            ? evalSync(node.argument.property, scope)
            : node.argument.property.name;
          const cur = Number(getMemberValue(obj, prop));
          const next = cur + delta;
          setMemberValue(obj, prop, next);
          return node.prefix ? next : cur;
        }
        throw new SandboxError('Invalid update target');
      }

      case 'BinaryExpression':
        return applyBinaryOp(node.operator, evalSync(node.left, scope), evalSync(node.right, scope));

      case 'LogicalExpression': {
        const left = evalSync(node.left, scope);
        if (node.operator === '&&') return left ? evalSync(node.right, scope) : left;
        if (node.operator === '||') return left ? left : evalSync(node.right, scope);
        if (node.operator === '??') return left !== null && left !== undefined ? left : evalSync(node.right, scope);
        throw new SandboxError(`Unsupported logical operator "${node.operator}"`);
      }

      case 'AssignmentExpression': {
        if (node.operator === '=') {
          return assignPatternSync(node.left, evalSync(node.right, scope), scope);
        }
        if (node.operator === '??=' || node.operator === '||=' || node.operator === '&&=') {
          const cur = node.left.type === 'Identifier'
            ? scope.get(node.left.name)
            : getMemberValue(
                evalSync(node.left.object, scope),
                node.left.computed ? evalSync(node.left.property, scope) : node.left.property.name
              );
          const shouldAssign =
            (node.operator === '??=' && (cur === null || cur === undefined)) ||
            (node.operator === '||=' && !cur) ||
            (node.operator === '&&=' && Boolean(cur));
          if (!shouldAssign) return cur;
          return assignPatternSync(node.left, evalSync(node.right, scope), scope);
        }
        if (node.left.type === 'Identifier') {
          const cur = scope.get(node.left.name);
          return scope.set(node.left.name, applyAssignOp(node.operator, cur, evalSync(node.right, scope)));
        }
        if (node.left.type === 'MemberExpression') {
          const obj = evalSync(node.left.object, scope);
          const prop = node.left.computed ? evalSync(node.left.property, scope) : node.left.property.name;
          const cur = getMemberValue(obj, prop);
          return setMemberValue(obj, prop, applyAssignOp(node.operator, cur, evalSync(node.right, scope)));
        }
        throw new SandboxError('Invalid assignment target');
      }

      case 'ChainExpression':
        return evalSync(node.expression, scope);

      case 'MemberExpression': {
        const obj = evalSync(node.object, scope);
        if (node.optional && (obj === null || obj === undefined)) return undefined;
        const prop = node.computed ? evalSync(node.property, scope) : node.property.name;
        return getMemberValue(obj, prop);
      }

      case 'CallExpression': {
        let thisArg;
        let fn;
        if (node.callee.type === 'MemberExpression') {
          thisArg = evalSync(node.callee.object, scope);
          if (node.callee.optional && (thisArg === null || thisArg === undefined)) return undefined;
          const prop = node.callee.computed
            ? evalSync(node.callee.property, scope)
            : node.callee.property.name;
          fn = getMemberValue(thisArg, prop);
        } else {
          fn = evalSync(node.callee, scope);
        }
        if (node.optional && (fn === null || fn === undefined)) return undefined;
        if (typeof fn !== 'function') {
          throw new SandboxError(`TypeError: callee is not a function`);
        }
        const args = [];
        for (const a of node.arguments) {
          if (a.type === 'SpreadElement') args.push(...evalSync(a.argument, scope));
          else args.push(evalSync(a, scope));
        }
        return fn.apply(thisArg, args);
      }

      case 'NewExpression': {
        const Ctor = evalSync(node.callee, scope);
        if (!allowedConstructors.has(Ctor)) {
          throw new SandboxError(`SecurityError: Constructor is not allowed in sandbox`);
        }
        const args = [];
        for (const a of node.arguments) {
          if (a.type === 'SpreadElement') args.push(...evalSync(a.argument, scope));
          else args.push(evalSync(a, scope));
        }
        return new Ctor(...args);
      }

      case 'AwaitExpression':
        throw new SandboxError('SyntaxError: await is only valid in async functions or top-level script');

      default:
        throw new SandboxError(`Unsupported JS syntax: ${node.type}`);
    }
  }

  // --- Asynchronous Evaluator (supports await & top-level execution) ---
  async function evalBlockAsync(stmts, scope) {
    hoistDeclarations(stmts, scope);
    for (const stmt of stmts) {
      const res = await evalAsync(stmt, scope);
      if (res instanceof ReturnSignal || res instanceof BreakSignal || res instanceof ContinueSignal) {
        return res;
      }
    }
    return undefined;
  }

  async function evalAsync(node, scope) {
    if (!node) return undefined;
    tick();

    switch (node.type) {
      case 'EmptyStatement':
        return undefined;
      case 'Program':
        return await evalBlockAsync(node.body, scope);
      case 'BlockStatement':
        return await evalBlockAsync(node.body, new Scope(scope, false));
      case 'ExpressionStatement':
        return await evalAsync(node.expression, scope);
      case 'ReturnStatement':
        return new ReturnSignal(node.argument ? await evalAsync(node.argument, scope) : undefined);
      case 'BreakStatement':
        return new BreakSignal(node.label ? node.label.name : null);
      case 'ContinueStatement':
        return new ContinueSignal(node.label ? node.label.name : null);
      case 'ThrowStatement':
        throw await evalAsync(node.argument, scope);
      case 'ExportDefaultDeclaration':
        if (node.declaration.type === 'FunctionDeclaration') {
          const fn = createFunctionWrapper(node.declaration, scope);
          if (node.declaration.id) scope.declare(node.declaration.id.name, fn, 'var');
          defaultExportValue = fn;
        } else {
          defaultExportValue = await evalAsync(node.declaration, scope);
        }
        return undefined;

      case 'VariableDeclaration': {
        for (const decl of node.declarations) {
          const val = decl.init ? await evalAsync(decl.init, scope) : undefined;
          await bindPatternAsync(decl.id, val, scope, node.kind);
        }
        return undefined;
      }
      case 'FunctionDeclaration':
        return undefined;

      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        return createFunctionWrapper(node, scope);

      case 'IfStatement': {
        if (await evalAsync(node.test, scope)) {
          return await evalAsync(node.consequent, scope);
        } else if (node.alternate) {
          return await evalAsync(node.alternate, scope);
        }
        return undefined;
      }

      case 'ConditionalExpression':
        return (await evalAsync(node.test, scope))
          ? await evalAsync(node.consequent, scope)
          : await evalAsync(node.alternate, scope);

      case 'WhileStatement': {
        while (await evalAsync(node.test, scope)) {
          const sig = await evalAsync(node.body, scope);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
        }
        return undefined;
      }

      case 'DoWhileStatement': {
        do {
          const sig = await evalAsync(node.body, scope);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
        } while (await evalAsync(node.test, scope));
        return undefined;
      }

      case 'ForStatement': {
        const loopScope = new Scope(scope, false);
        if (node.init) await evalAsync(node.init, loopScope);
        while (!node.test || (await evalAsync(node.test, loopScope))) {
          const sig = await evalAsync(node.body, new Scope(loopScope, false));
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
          if (node.update) await evalAsync(node.update, loopScope);
        }
        return undefined;
      }

      case 'ForOfStatement': {
        const iterable = await evalAsync(node.right, scope);
        if (node.await) {
          for await (const item of iterable) {
            const iterScope = new Scope(scope, false);
            if (node.left.type === 'VariableDeclaration') {
              await bindPatternAsync(node.left.declarations[0].id, item, iterScope, node.left.kind);
            } else {
              await assignPatternAsync(node.left, item, iterScope);
            }
            const sig = await evalAsync(node.body, iterScope);
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ReturnSignal) return sig;
          }
        } else {
          for (const item of iterable) {
            const iterScope = new Scope(scope, false);
            if (node.left.type === 'VariableDeclaration') {
              await bindPatternAsync(node.left.declarations[0].id, item, iterScope, node.left.kind);
            } else {
              await assignPatternAsync(node.left, item, iterScope);
            }
            const sig = await evalAsync(node.body, iterScope);
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ReturnSignal) return sig;
          }
        }
        return undefined;
      }

      case 'ForInStatement': {
        const obj = await evalAsync(node.right, scope);
        for (const key in obj) {
          if (FORBIDDEN_PROPS.has(key)) continue;
          const iterScope = new Scope(scope, false);
          if (node.left.type === 'VariableDeclaration') {
            await bindPatternAsync(node.left.declarations[0].id, key, iterScope, node.left.kind);
          } else {
            await assignPatternAsync(node.left, key, iterScope);
          }
          const sig = await evalAsync(node.body, iterScope);
          if (sig instanceof BreakSignal) break;
          if (sig instanceof ReturnSignal) return sig;
        }
        return undefined;
      }

      case 'SwitchStatement': {
        const disc = await evalAsync(node.discriminant, scope);
        const switchScope = new Scope(scope, false);
        let matched = false;
        let defaultCase = null;
        for (const c of node.cases) {
          if (!c.test) {
            defaultCase = c;
            continue;
          }
          if (!matched && (await evalAsync(c.test, switchScope)) === disc) matched = true;
          if (matched) {
            const sig = await evalBlockAsync(c.consequent, switchScope);
            if (sig instanceof BreakSignal) return undefined;
            if (sig instanceof ReturnSignal || sig instanceof ContinueSignal) return sig;
          }
        }
        if (!matched && defaultCase) {
          const sig = await evalBlockAsync(defaultCase.consequent, switchScope);
          if (sig instanceof BreakSignal) return undefined;
          if (sig instanceof ReturnSignal || sig instanceof ContinueSignal) return sig;
        }
        return undefined;
      }

      case 'TryStatement': {
        let pendingResult;
        let hasPendingError = false;
        let pendingError;
        try {
          pendingResult = await evalAsync(node.block, scope);
        } catch (err) {
          if (node.handler) {
            const catchScope = new Scope(scope, false);
            if (node.handler.param) {
              await bindPatternAsync(node.handler.param, err, catchScope, 'let');
            }
            try {
              pendingResult = await evalBlockAsync(node.handler.body.body, catchScope);
            } catch (catchErr) {
              hasPendingError = true;
              pendingError = catchErr;
            }
          } else {
            hasPendingError = true;
            pendingError = err;
          }
        }
        if (node.finalizer) {
          const finRes = await evalAsync(node.finalizer, scope);
          if (finRes instanceof ReturnSignal || finRes instanceof BreakSignal || finRes instanceof ContinueSignal) {
            return finRes;
          }
        }
        if (hasPendingError) throw pendingError;
        return pendingResult;
      }

      case 'Identifier':
        return scope.get(node.name);
      case 'ThisExpression':
        return scope.hasOwn('this') ? scope.get('this') : undefined;
      case 'Literal':
        return node.regex ? new RegExp(node.regex.pattern, node.regex.flags) : node.value;

      case 'TemplateLiteral': {
        let out = '';
        for (let i = 0; i < node.quasis.length; i++) {
          out += node.quasis[i].value.cooked ?? node.quasis[i].value.raw;
          if (i < node.expressions.length) {
            out += String(await evalAsync(node.expressions[i], scope));
          }
        }
        return out;
      }

      case 'ArrayExpression': {
        const out = [];
        for (const el of node.elements) {
          if (!el) out.push(undefined);
          else if (el.type === 'SpreadElement') out.push(...(await evalAsync(el.argument, scope)));
          else out.push(await evalAsync(el, scope));
        }
        return out;
      }

      case 'ObjectExpression': {
        const obj = {};
        for (const prop of node.properties) {
          if (prop.type === 'SpreadElement') {
            const src = await evalAsync(prop.argument, scope);
            if (src && typeof src === 'object') {
              for (const [k, v] of Object.entries(src)) {
                if (!FORBIDDEN_PROPS.has(k)) obj[k] = v;
              }
            }
          } else {
            const key = normalizePropKey(prop.computed ? await evalAsync(prop.key, scope) : (prop.key.name ?? prop.key.value));
            obj[key] = await evalAsync(prop.value, scope);
          }
        }
        return obj;
      }

      case 'SequenceExpression': {
        let val;
        for (const ex of node.expressions) val = await evalAsync(ex, scope);
        return val;
      }

      case 'UnaryExpression': {
        if (node.operator === 'typeof') {
          if (node.argument.type === 'Identifier') {
            try { return typeof scope.get(node.argument.name); } catch { return 'undefined'; }
          }
          return typeof (await evalAsync(node.argument, scope));
        }
        if (node.operator === 'delete') {
          if (node.argument.type === 'MemberExpression') {
            const obj = await evalAsync(node.argument.object, scope);
            const prop = node.argument.computed
              ? await evalAsync(node.argument.property, scope)
              : node.argument.property.name;
            const key = normalizePropKey(prop);
            return delete obj[key];
          }
          return true;
        }
        const arg = await evalAsync(node.argument, scope);
        switch (node.operator) {
          case '!': return !arg;
          case '-': return -arg;
          case '+': return +arg;
          case '~': return ~arg;
          case 'void': return undefined;
          default: throw new SandboxError(`Unsupported unary operator "${node.operator}"`);
        }
      }

      case 'UpdateExpression': {
        const delta = node.operator === '++' ? 1 : -1;
        if (node.argument.type === 'Identifier') {
          const cur = Number(scope.get(node.argument.name));
          const next = cur + delta;
          scope.set(node.argument.name, next);
          return node.prefix ? next : cur;
        }
        if (node.argument.type === 'MemberExpression') {
          const obj = await evalAsync(node.argument.object, scope);
          const prop = node.argument.computed
            ? await evalAsync(node.argument.property, scope)
            : node.argument.property.name;
          const cur = Number(getMemberValue(obj, prop));
          const next = cur + delta;
          setMemberValue(obj, prop, next);
          return node.prefix ? next : cur;
        }
        throw new SandboxError('Invalid update target');
      }

      case 'BinaryExpression':
        return applyBinaryOp(node.operator, await evalAsync(node.left, scope), await evalAsync(node.right, scope));

      case 'LogicalExpression': {
        const left = await evalAsync(node.left, scope);
        if (node.operator === '&&') return left ? await evalAsync(node.right, scope) : left;
        if (node.operator === '||') return left ? left : await evalAsync(node.right, scope);
        if (node.operator === '??') return left !== null && left !== undefined ? left : await evalAsync(node.right, scope);
        throw new SandboxError(`Unsupported logical operator "${node.operator}"`);
      }

      case 'AssignmentExpression': {
        if (node.operator === '=') {
          return await assignPatternAsync(node.left, await evalAsync(node.right, scope), scope);
        }
        if (node.operator === '??=' || node.operator === '||=' || node.operator === '&&=') {
          const cur = node.left.type === 'Identifier'
            ? scope.get(node.left.name)
            : getMemberValue(
                await evalAsync(node.left.object, scope),
                node.left.computed ? await evalAsync(node.left.property, scope) : node.left.property.name
              );
          const shouldAssign =
            (node.operator === '??=' && (cur === null || cur === undefined)) ||
            (node.operator === '||=' && !cur) ||
            (node.operator === '&&=' && Boolean(cur));
          if (!shouldAssign) return cur;
          return await assignPatternAsync(node.left, await evalAsync(node.right, scope), scope);
        }
        if (node.left.type === 'Identifier') {
          const cur = scope.get(node.left.name);
          return scope.set(node.left.name, applyAssignOp(node.operator, cur, await evalAsync(node.right, scope)));
        }
        if (node.left.type === 'MemberExpression') {
          const obj = await evalAsync(node.left.object, scope);
          const prop = node.left.computed ? await evalAsync(node.left.property, scope) : node.left.property.name;
          const cur = getMemberValue(obj, prop);
          return setMemberValue(obj, prop, applyAssignOp(node.operator, cur, await evalAsync(node.right, scope)));
        }
        throw new SandboxError('Invalid assignment target');
      }

      case 'ChainExpression':
        return await evalAsync(node.expression, scope);

      case 'MemberExpression': {
        const obj = await evalAsync(node.object, scope);
        if (node.optional && (obj === null || obj === undefined)) return undefined;
        const prop = node.computed ? await evalAsync(node.property, scope) : node.property.name;
        return getMemberValue(obj, prop);
      }

      case 'CallExpression': {
        let thisArg;
        let fn;
        if (node.callee.type === 'MemberExpression') {
          thisArg = await evalAsync(node.callee.object, scope);
          if (node.callee.optional && (thisArg === null || thisArg === undefined)) return undefined;
          const prop = node.callee.computed
            ? await evalAsync(node.callee.property, scope)
            : node.callee.property.name;
          fn = getMemberValue(thisArg, prop);
        } else {
          fn = await evalAsync(node.callee, scope);
        }
        if (node.optional && (fn === null || fn === undefined)) return undefined;
        if (typeof fn !== 'function') {
          throw new SandboxError(`TypeError: callee is not a function`);
        }
        const args = [];
        for (const a of node.arguments) {
          if (a.type === 'SpreadElement') args.push(...(await evalAsync(a.argument, scope)));
          else args.push(await evalAsync(a, scope));
        }
        return fn.apply(thisArg, args);
      }

      case 'NewExpression': {
        const Ctor = await evalAsync(node.callee, scope);
        if (!allowedConstructors.has(Ctor)) {
          throw new SandboxError(`SecurityError: Constructor is not allowed in sandbox`);
        }
        const args = [];
        for (const a of node.arguments) {
          if (a.type === 'SpreadElement') args.push(...(await evalAsync(a.argument, scope)));
          else args.push(await evalAsync(a, scope));
        }
        return new Ctor(...args);
      }

      case 'AwaitExpression':
        return await evalAsync(node.argument, scope);

      default:
        throw new SandboxError(`Unsupported JS syntax: ${node.type}`);
    }
  }

  const execScope = new Scope(rootScope, true);
  let timeoutId;
  const runPromise = (async () => {
    const sig = await evalAsync(ast, execScope);

    if (isModuleMode) {
      if (typeof defaultExportValue === 'function') {
        return await defaultExportValue(context);
      }
      return defaultExportValue;
    }

    if (sig instanceof ReturnSignal) {
      return sig.value;
    }
    return undefined;
  })();

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      abortController.abort(new SandboxError(`Execution timed out after ${timeoutMs}ms`));
      reject(new SandboxError(`Execution timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([runPromise, timeoutPromise]);
  } finally {
    clearTimeout(timeoutId);
  }
}
