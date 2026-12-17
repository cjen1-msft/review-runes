export function findEnclosingFunction(spans, line) {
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
