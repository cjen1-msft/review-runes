// Return the desired row centre in viewport pixels, or null to highlight in place.
export function jumpPosition({height,top,rowHeight,inset,selected}) {
  const y = top+rowHeight/2;
  if (selected && top+rowHeight > inset && top < height) return height/2;
  if (inset-y > 2*height || y-height > 2*height) return height/2;
  const upper = Math.max(height*.1,inset+rowHeight/2);
  if (y < upper) return upper;
  if (y > height*.9) return height*.9;
  return null;
}

export function createBreadcrumbs(limit=16) {
  const positions = new Map();
  const key = ({view,file,line,side}) => `${view}:${side}:${line}:${file}`;
  return {
    jump(previous,next,position) {
      const destination = key(next);
      const saved = positions.get(destination);
      positions.delete(destination);
      if (previous && position !== undefined) {
        const origin = key(previous);
        positions.delete(origin);
        positions.set(origin,position);
        if (positions.size > limit) positions.delete(positions.keys().next().value);
      }
      return saved;
    },
    clear() { positions.clear(); }
  };
}
