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
