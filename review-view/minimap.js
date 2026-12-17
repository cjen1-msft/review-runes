export function minimap(root) {
  const canvas = root.querySelector('canvas');
  const thumb = root.querySelector('div');
  const bitmaps = new Map();
  let pane, rows, cacheKey, grab;

  function track() {
    if (!pane || !pane.scrollHeight) return;
    const scale = canvas.clientHeight / pane.scrollHeight;
    thumb.style.height = `${pane.clientHeight*scale}px`;
    thumb.style.top = `${pane.scrollTop*scale}px`;
  }

  function renderTo(target, width, height) {
    target.width = width*devicePixelRatio;
    target.height = height*devicePixelRatio;
    const ctx = target.getContext('2d');
    ctx.scale(devicePixelRatio,devicePixelRatio);
    const step = height/rows.length;
    const unit = width/100;
    for (const [i,{text,change}] of rows.entries()) {
      const y = Math.floor(i*step);
      if (change) {
        ctx.fillStyle = change+'38';
        ctx.fillRect(0,y,width,Math.max(1,step));
        ctx.fillStyle = change;
        ctx.fillRect(0,y,4,Math.max(2,step));
      }
      ctx.fillStyle = change || '#8190a455';
      for (const word of text.slice(0,100).replaceAll('\t','    ').matchAll(/\S+/g))
        ctx.fillRect(6+word.index*unit,y,word[0].length*unit,Math.max(0.5,step*0.65));
    }
  }

  function draw() {
    if (!pane || !root.clientHeight) return;
    const height = Math.min(root.clientHeight,rows.length*3);
    const width = root.clientWidth;
    const pw = width*devicePixelRatio;
    const ph = height*devicePixelRatio;
    canvas.style.height = `${height}px`;
    const cached = cacheKey && bitmaps.get(cacheKey);
    if (cached && cached.pw === pw && cached.ph === ph) {
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0,0,pw,ph);
      ctx.drawImage(cached.buffer,0,0);
      track();
      return;
    }
    renderTo(canvas,width,height);
    if (cacheKey) {
      const buffer = document.createElement('canvas');
      buffer.width = pw;
      buffer.height = ph;
      buffer.getContext('2d').drawImage(canvas,0,0);
      bitmaps.delete(cacheKey);
      bitmaps.set(cacheKey,{buffer,pw,ph,rows});
    }
    track();
  }
  new ResizeObserver(draw).observe(root);
  function move(event) {
    const y = event.clientY-canvas.getBoundingClientRect().top-grab;
    pane.scrollTop = y*pane.scrollHeight/canvas.clientHeight;
  }
  root.onpointerdown = event => {
    root.setPointerCapture(event.pointerId);
    grab = event.target === thumb ? event.clientY-thumb.getBoundingClientRect().top : thumb.clientHeight/2;
    move(event);
  };
  root.onpointermove = event => {
    if (pane && root.hasPointerCapture(event.pointerId)) move(event);
  };
  return {
    evict(key) {
      bitmaps.delete(key);
    },
    reset() {
      bitmaps.clear();
    },
    clear() {
      pane?.removeEventListener('scroll',track);
      pane = rows = cacheKey = undefined;
      root.hidden = true;
    },
    show(element,item,changes,key) {
      pane?.removeEventListener('scroll',track);
      cacheKey = key;
      const cached = key && bitmaps.get(key);
      if (cached) {
        rows = cached.rows;
        bitmaps.delete(key);
        bitmaps.set(key,cached);
      } else {
        const diff = item.fileDiff;
        const lines = diff ? diff.additionLines : item.file.contents.split('\n');
        rows = [];
        let index = 0;
        for (const block of changes) {
          while (index < block.newIndex) rows.push({text:lines[index++]});
          for (let i=0;i<block.deletions;i++)
            rows.push({text:diff.deletionLines[block.oldIndex+i],change:'#e05352'});
          for (let i=0;i<block.additions;i++) rows.push({text:lines[index++],change:'#24aa71'});
        }
        while (index < lines.length) rows.push({text:lines[index++]});
      }
      if (!rows.length) {
        pane = rows = cacheKey = undefined;
        root.hidden = true;
        return;
      }
      pane = element;
      pane.addEventListener('scroll',track);
      root.hidden = false;
      draw();
    }
  };
}
