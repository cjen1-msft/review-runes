const {createHash} = require('node:crypto');
const path = require('node:path');
const Parser = require('web-tree-sitter');

const GRAMMARS = {
  '.c': 'c',
  '.h': 'cpp', '.hh': 'cpp', '.hpp': 'cpp', '.hxx': 'cpp', '.h++': 'cpp',
  '.cc': 'cpp', '.cpp': 'cpp', '.cxx': 'cpp', '.c++': 'cpp', '.ipp': 'cpp', '.tpp': 'cpp', '.inl': 'cpp',
  '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascript',
  '.ts': 'typescript', '.mts': 'typescript', '.cts': 'typescript',
  '.tsx': 'tsx',
  '.py': 'python',
  '.rs': 'rust',
  '.go': 'go',
  '.java': 'java',
  '.cs': 'c_sharp',
  '.rb': 'ruby',
  '.php': 'php',
  '.swift': 'swift',
  '.kt': 'kotlin', '.kts': 'kotlin',
  '.lua': 'lua',
  '.sh': 'bash', '.bash': 'bash',
  '.zig': 'zig',
  '.scala': 'scala',
  '.dart': 'dart',
  '.m': 'objc', '.mm': 'objc'
};

const FUNCTION_NODES = new Set([
  'function_definition',
  'function_declaration',
  'method_definition',
  'method_declaration',
  'constructor_declaration',
  'destructor_declaration',
  'function_item',
  'function_signature_item',
  'method',
  'singleton_method',
  'arrow_function',
  'function_expression',
  'function',
  'func_literal',
  'lambda_declaration',
  'init_declaration',
  'deinit_declaration',
  'FnProto'
]);

// Exclude anonymous inline callbacks/arrows unless assigned to a named variable/property.
const ANONYMOUS_ASSIGNABLE = new Set(['arrow_function', 'function_expression', 'function', 'func_literal']);
const NAMED_PARENTS = new Set(['variable_declarator', 'pair', 'property_definition', 'public_field_definition', 'assignment_expression']);

const MAX_BLOB_CACHE = 512;
const blobCache = new Map();
const languages = new Map();
let ready;
let parser;

async function ensureReady() {
  if (!ready) {
    ready = Parser.init().then(() => {
      parser = new Parser();
    });
  }
  await ready;
}

function grammarFor(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  return GRAMMARS[ext] || null;
}

async function loadLanguage(grammar) {
  if (!languages.has(grammar)) {
    const wasmPath = require.resolve(`tree-sitter-wasms/out/tree-sitter-${grammar}.wasm`);
    languages.set(grammar, Parser.Language.load(wasmPath));
  }
  return languages.get(grammar);
}

function openingRowFor(node) {
  if (ANONYMOUS_ASSIGNABLE.has(node.type) && node.parent && NAMED_PARENTS.has(node.parent.type)) {
    return node.parent.startPosition.row;
  }
  const declarator = node.childForFieldName?.('declarator');
  if (declarator) return declarator.startPosition.row;
  const name = node.childForFieldName?.('name');
  if (name) return name.startPosition.row;
  return node.startPosition.row;
}

function collectSpans(rootNode, lines) {
  const spans = [];
  const cursor = rootNode.walk();
  let visitedChildren = false;
  while (true) {
    if (!visitedChildren) {
      if (FUNCTION_NODES.has(cursor.nodeType)) {
        const node = cursor.currentNode();
        const isAnon = ANONYMOUS_ASSIGNABLE.has(node.type);
        const keep = !isAnon || (node.parent && NAMED_PARENTS.has(node.parent.type));
        if (keep) {
          const row = openingRowFor(node);
          const startLine = row + 1;
          const endLine = node.endPosition.row + 1;
          if (endLine > startLine && row >= 0 && row < lines.length) {
            spans.push({startLine, endLine, text: lines[row].trim()});
          }
        }
      }
      if (cursor.gotoFirstChild()) continue;
    }
    if (cursor.gotoNextSibling()) {
      visitedChildren = false;
      continue;
    }
    if (!cursor.gotoParent()) break;
    visitedChildren = true;
  }
  spans.sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);
  return spans;
}

function cacheKey(grammar, contents) {
  return `${grammar}:${createHash('sha256').update(contents).digest('hex')}`;
}

async function extractFunctions(filePath, contents) {
  const grammar = grammarFor(filePath);
  if (!grammar || !contents) return [];
  const key = cacheKey(grammar, contents);
  if (blobCache.has(key)) {
    const hit = blobCache.get(key);
    blobCache.delete(key);
    blobCache.set(key, hit);
    return hit;
  }
  await ensureReady();
  const language = await loadLanguage(grammar);
  parser.setLanguage(language);
  const tree = parser.parse(contents);
  const lines = contents.split('\n');
  const spans = collectSpans(tree.rootNode, lines);
  tree.delete();
  blobCache.set(key, spans);
  if (blobCache.size > MAX_BLOB_CACHE) {
    blobCache.delete(blobCache.keys().next().value);
  }
  return spans;
}

function findEnclosingFunction(spans, line) {
  if (!spans || !spans.length || !line) return null;
  let lo = 0;
  let hi = spans.length - 1;
  let match = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid].startLine < line) {
      match = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  for (let i = match; i >= 0; i--) {
    if (line <= spans[i].endLine) return spans[i];
  }
  return null;
}

function clearBlobCache() {
  blobCache.clear();
}

function blobCacheSize() {
  return blobCache.size;
}

module.exports = {
  grammarFor,
  extractFunctions,
  findEnclosingFunction,
  clearBlobCache,
  blobCacheSize
};
