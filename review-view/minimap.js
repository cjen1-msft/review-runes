export function minimap(root) {
  const canvas = root.querySelector('canvas');
  const thumb = root.querySelector('div');
  let pane, rows, grab;

  function track() {
    const scale = canvas.clientHeight / pane.scrollHeight;
    thumb.style.height = `${pane.clientHeight*scale}px`;
    thumb.style.top = `${pane.scrollTop*scale}px`;
  }

  function draw() {
    if (!pane || !root.clientHeight) return;
    const height = Math.min(root.clientHeight,rows.length*3);
    const width = root.clientWidth;
    canvas.style.height = `${height}px`;
    canvas.width = width*devicePixelRatio;
    canvas.height = height*devicePixelRatio;
    const ctx = canvas.getContext('2d');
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
    clear() {
      pane?.removeEventListener('scroll',track);
      pane = rows = undefined;
      root.hidden = true;
    },
    show(element,item,changes) {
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
      if (!rows.length) return;
      pane = element;
      pane.addEventListener('scroll',track);
      root.hidden = false;
      draw();
    }
  };
}
