export const MOUNTED_CACHE_BYTES = 100 * 1024 * 1024;
const BASE_VIEW_BYTES = 2 * 1024 * 1024;
const AST_DOM_MULTIPLIER = 6;

function linesBytes(lines) {
  let chars = 0;
  for (let i = 0; i < lines.length; i++) chars += lines[i].length + 1;
  return chars * 2;
}

export function estimateEntryBytes(item, dpr = globalThis.devicePixelRatio || 1) {
  const diff = item.fileDiff;
  const textBytes = diff
    ? linesBytes(diff.additionLines) + linesBytes(diff.deletionLines)
    : (item.file?.contents?.length ?? 0) * 2;
  const lineCount = diff
    ? diff.additionLines.length + diff.deletionLines.length
    : (item.file?.contents?.split('\n').length ?? 0);
  const minimapBytes = lineCount * 64 + Math.round(110 * 800 * 4 * dpr * dpr);
  return textBytes + textBytes * AST_DOM_MULTIPLIER + BASE_VIEW_BYTES + minimapBytes;
}

export function createMountedCache({budgetBytes = MOUNTED_CACHE_BYTES, dispose} = {}) {
  const entries = new Map();
  let totalBytes = 0;

  function removeEntry(key) {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    totalBytes -= entry.bytes;
    dispose?.(key, entry);
  }

  function evict(activeKey) {
    if (totalBytes <= budgetBytes) return;
    for (const key of [...entries.keys()]) {
      if (totalBytes <= budgetBytes) break;
      if (key === activeKey) continue;
      removeEntry(key);
    }
  }

  return {
    get size() { return entries.size; },
    get totalBytes() { return totalBytes; },
    has(key) { return entries.has(key); },
    get(key) { return entries.get(key); },
    values() { return entries.values(); },
    touch(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry;
    },
    set(key, entry, bytes, activeKey = key) {
      if (entries.has(key)) removeEntry(key);
      entry.bytes = bytes;
      entries.set(key, entry);
      totalBytes += bytes;
      evict(activeKey);
      return entry;
    },
    evict,
    clear() {
      for (const key of [...entries.keys()]) removeEntry(key);
      totalBytes = 0;
    }
  };
}
