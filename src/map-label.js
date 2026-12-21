// Labels are informational. Keep the current selection while the mouse crosses
// one, and ignore taps even where an underlying station's 44px target extends.
export function overLabel({target,clientX,clientY},label) {
  if (!label) return false;
  if (target && label.contains(target)) return true;
  const {left,right,top,bottom}=label.getBoundingClientRect();
  return clientX>=left && clientX<=right && clientY>=top && clientY<=bottom;
}

// Check positions around the crosshair and against the map edges. Penalize
// overlap with a dot more heavily than moving the label a few pixels away.
export function labelPosition(anchor,points,{width,height},{width:w,height:h}) {
  const x=anchor.x*width, y=anchor.y*height;
  const inset=4, gap=16, radius=9;
  const clamp=(n,max)=>Math.max(inset,Math.min(n,max-inset));
  let best={left:inset,top:inset}, lowest=Infinity;
  for (const row of [y-gap-h,y+gap,y-h/2,inset,height-h-inset]) {
    for (const column of [x-w/2,x-w,x,x-gap-w,x+gap,inset,width-w-inset]) {
      const left=clamp(column,width-w), top=clamp(row,height-h);
      const dx=Math.abs(x-left-w/2), dy=Math.abs(y-top-h/2);
      if (dx<w/2+radius && dy<h/2+radius) continue;
      let score=Math.hypot(dx,dy);
      for (const p of points) {
        const distance=Math.max(left-p.x*width,p.x*width-left-w,top-p.y*height,p.y*height-top-h);
        score+=radius*Math.max(0,radius-distance);
      }
      if (score<lowest) {
        best={left,top};
        lowest=score;
      }
    }
  }
  return best;
}
