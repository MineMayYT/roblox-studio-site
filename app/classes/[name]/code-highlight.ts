export function highlightLuau(code: string): string {
  if (!code) return '';

  const tokenRegex =
    /(--\[\[[\s\S]*?\]\]|--[^\n]*)|(\[\[[\s\S]*?\]\]|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([a-zA-Z_][a-zA-Z0-9_]*)|([^\s\w"']+|["'])|(\s+)/g;

  const KEYWORDS = new Set([
    'and',
    'break',
    'do',
    'else',
    'elseif',
    'end',
    'for',
    'function',
    'if',
    'in',
    'local',
    'not',
    'or',
    'repeat',
    'return',
    'then',
    'until',
    'while',
    'export',
    'type',
    'continue',
  ]);

  const SPECIAL_LITERALS = new Set(['nil', 'true', 'false']);

  const BUILTINS = new Set([
    'game',
    'workspace',
    'script',
    'plugin',
    'shared',
    '_G',
    '_VERSION',
    'Instance',
    'Vector3',
    'Vector2',
    'CFrame',
    'Color3',
    'UDim2',
    'UDim',
    'BrickColor',
    'Ray',
    'TweenInfo',
    'NumberRange',
    'NumberSequence',
    'ColorSequence',
    'Rect',
    'Faces',
    'Axes',
    'Region3',
    'PhysicalProperties',
    'math',
    'table',
    'task',
    'string',
    'coroutine',
    'debug',
    'os',
    'utf8',
    'print',
    'warn',
    'error',
    'assert',
    'typeof',
    'pairs',
    'ipairs',
    'next',
    'select',
    'pcall',
    'xpcall',
    'wait',
    'delay',
    'spawn',
    'require',
  ]);

  let html = '';
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(code)) !== null) {
    const [full, comment, str, num, word, op, space] = match;

    if (comment) {
      html += `<span class="tok-comment">${escapeHtml(comment)}</span>`;
    } else if (str) {
      html += `<span class="tok-string">${escapeHtml(str)}</span>`;
    } else if (num) {
      html += `<span class="tok-number">${escapeHtml(num)}</span>`;
    } else if (word) {
      if (SPECIAL_LITERALS.has(word)) {
        html += `<span class="tok-literal">${escapeHtml(word)}</span>`;
      } else if (KEYWORDS.has(word)) {
        html += `<span class="tok-keyword">${escapeHtml(word)}</span>`;
      } else if (BUILTINS.has(word)) {
        html += `<span class="tok-builtin">${escapeHtml(word)}</span>`;
      } else {
        html += `<span class="tok-ident">${escapeHtml(word)}</span>`;
      }
    } else if (op) {
      html += `<span class="tok-operator">${escapeHtml(op)}</span>`;
    } else if (space) {
      html += space;
    }
  }

  return html;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
