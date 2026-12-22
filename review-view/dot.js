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

// Graphviz emits its own defaults too. Mark only colours supplied by the author.
function colours({color,fillcolor,fontcolor}) {
  const attrs = {};
  if (color) attrs.color = color;
  if (fillcolor) attrs.fillcolor = fillcolor;
  if (fontcolor) attrs.fontcolor = fontcolor;
  return {...attrs,class:Object.keys(attrs).join(' ')};
}

function render(viz,{dot,width,folded}) {
  // Let Graphviz parse DOT, but own presentation and navigation.
  const {objects=[],edges=[],directed,_subgraph_cnt:count=0} =
    JSON.parse(viz.renderString(dot,{format:'dot_json'}));
  if (objects.length === count) throw Error('No nodes in diagram.');
  const graph = {
    directed, nodes:[], edges:[], subgraphs:[],
    graphAttributes:{bgcolor:'transparent',ranksep:0.3,nodesep:0.15,fontname:'Arial',fontsize:15,outputorder:'edgesfirst'},
    nodeAttributes:{shape:'box',style:'rounded,filled',fontname:'Arial',fontsize:15,margin:'0.21,0.10'},
    edgeAttributes:{arrowsize:0.65,fontname:'Arial',fontsize:15}
  };
  const links = {};
  const owners = new Map();
  const names = new Map();
  for (const group of objects.slice(0,count)) {
    if (!group.name.startsWith('cluster') || !group.nodes?.length) continue;
    const id = `group${group._gvid}`;
    const label = group.label || group.name;
    const closed = folded.includes(id);
    const children = [];
    const paint = colours({...group,fillcolor:group.fillcolor || group.bgcolor});
    if (closed) graph.nodes.push({name:id,attributes:{id,label:`+  ${label} (${group.nodes.length})`,...paint}});
    else graph.subgraphs.push({name:`cluster_${id}`,nodes:children,
      graphAttributes:{id,label:`-  ${label}`,style:paint.fillcolor ? 'rounded,filled' : 'rounded',margin:10,labeljust:'l',
        color:'#8595aa',penwidth:2,...paint}});
    for (const n of group.nodes) {
      if (owners.has(n)) throw Error('Use separate, non-nested clusters.');
      owners.set(n,children);
      if (closed) names.set(n,id);
    }
  }
  const columns = Math.max(16,Math.floor((width-72)/7));
  for (const node of objects.slice(count)) {
    const n = node._gvid;
    if (names.has(n)) continue;
    const id = `step${n}`;
    names.set(n,id);
    let label = wrap(node.label === '\\N' ? node.name : node.label,columns);
    if (node.file) {
      const {file,line='1',open='review',side='new'} = node;
      links[id] = {file,line,open,side};
      label = `${file.split('/').pop()}:${side === 'old' ? '-' : ''}${line}\\n${label}`;
    }
    (owners.get(n) ?? graph.nodes).push({name:id,attributes:{id,label,...colours(node)}});
  }
  for (const edge of edges) {
    const tail = names.get(edge.tail), head = names.get(edge.head);
    if (tail === head && tail.startsWith('group')) continue;
    graph.edges.push({tail,head,attributes:{label:edge.label || '',style:edge.style || 'solid',...colours(edge)}});
  }
  return {svg:viz.renderString(graph,{format:'svg'}),links};
}

self.onmessage = async ({data}) => {
  try {
    self.postMessage({request:data.request,...render(await ready,data)});
  } catch (error) {
    self.postMessage({request:data.request,error:error.message});
  }
};
