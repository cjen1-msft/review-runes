import {instance} from '@viz-js/viz';

const ready = instance();

function wrap(label,limit) {
  return label.split(/\\n|\n/).map(line=>{
    const rows = [''];
    for (const word of line.split(/\s+/)) {
      const next = `${rows.at(-1)} ${word}`.trim();
      if (rows.at(-1) && next.length > limit) rows.push(word);
      else rows[rows.length-1] = next;
    }
    return rows.join('\\n');
  }).join('\\n');
}

// Fields Graphviz adds to its JSON, and links that would wrap shapes in <a>.
const internal = /^(_.*|name|bb|directed|strict|objects|edges|nodes|subgraphs|tail|head|id|class)$|(URL|href|tooltip)$/i;
const font = {fontname:'Arial',fontsize:15};

// Graphviz emits its own defaults too. Mark only colours supplied by the author.
function authored(item) {
  const attrs = Object.fromEntries(Object.entries(item).filter(([key])=>!internal.test(key)));
  return {...attrs,class:['color','fillcolor','fontcolor'].filter(key=>item[key]).join(' ')};
}

function render(viz,{dot,width}) {
  // 'nop' parses without laying out. Keep what the author wrote, but own fonts, box style and navigation.
  const source = JSON.parse(viz.renderString(dot,{format:'dot_json',engine:'nop'}));
  const {objects=[],edges=[],directed,strict,_subgraph_cnt:count=0} = source;
  if (objects.length === count) throw Error('No nodes in diagram.');
  const links = {};
  const columns = Math.max(16,Math.floor((width-72)/7));
  const nodes = objects.slice(count).map(node=>{
    const name = `step${node._gvid}`;
    let label = wrap(node.label === '\\N' ? node.name : node.label,columns);
    if (node.file) {
      const {file,line='1',open='review',side='new'} = node;
      links[name] = {file,line,open,side};
      label = `${file.split('/').pop()}:${side === 'old' ? '-' : ''}${line}\\n${label}`;
    }
    return {name,attributes:{margin:'0.21,0.10',...authored(node),...font,id:name,label,
      shape:'box',style:node.style === 'invis' ? 'invis' : 'rounded,filled'}};
  });
  const nested = new Set(objects.slice(0,count).flatMap(group=>group.subgraphs ?? []));
  function subgraph(id) {
    const group = objects[id];
    const cluster = group.name.startsWith('cluster');
    const fillcolor = group.fillcolor || group.bgcolor;
    return {
      name:group.name,
      nodes:(group.nodes ?? []).map(n=>({name:`step${n}`})),
      subgraphs:(group.subgraphs ?? []).map(subgraph),
      graphAttributes:cluster ? {margin:10,labeljust:'l',penwidth:2,...authored({...group,fillcolor}),...font,
        color:group.color || '#8595aa',label:group.label || group.name,
        style:fillcolor ? 'rounded,filled' : 'rounded'} : authored(group)
    };
  }
  return {links,svg:viz.renderString({
    directed,strict,nodes,
    edges:edges.map(edge=>({tail:`step${edge.tail}`,head:`step${edge.head}`,
      attributes:{arrowsize:0.65,...authored(edge),...font}})),
    subgraphs:objects.slice(0,count).map(group=>group._gvid).filter(id=>!nested.has(id)).map(subgraph),
    // Without newrank, rank=same across clusters crashes Graphviz.
    graphAttributes:{ranksep:0.3,nodesep:0.15,newrank:true,...authored(source),...font,
      bgcolor:'transparent',outputorder:'edgesfirst'}
  },{format:'svg'})};
}

self.onmessage = async ({data}) => {
  try {
    self.postMessage({request:data.request,...render(await ready,data)});
  } catch (error) {
    self.postMessage({request:data.request,error:error.message});
  }
};
