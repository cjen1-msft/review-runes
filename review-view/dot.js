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

function render(viz,{dot,width,folded}) {
  // Let Graphviz parse DOT, but own presentation and navigation.
  const {objects=[],edges=[],directed,_subgraph_cnt:count=0} =
    JSON.parse(viz.renderString(dot,{format:'dot_json'}));
  if (objects.length === count) throw Error('No nodes in diagram.');
  if (objects.some(node=>node.before)) {
    if (count || edges.length || objects.some(n=>!n.before || !n.after || !n.file || !n.line))
      throw Error('Use one node per comparison with before, after, file and line. No edges or groups.');
    return {rows:objects.map(({before,after,file,line})=>({before,after,file,line}))};
  }
  const graph = {
    directed, nodes:[], edges:[], subgraphs:[],
    graphAttributes:{bgcolor:'transparent',ranksep:0.3,nodesep:0.15,fontname:'Arial',fontsize:15,outputorder:'edgesfirst'},
    nodeAttributes:{shape:'box',style:'rounded,filled',fontname:'Arial',fontsize:15,margin:'0.21,0.10'},
    edgeAttributes:{arrowsize:0.65,fontname:'Arial',fontsize:11}
  };
  const links = {};
  const owners = new Map();
  const names = new Map();
  for (const group of objects.slice(0,count)) {
    if (!group.name.startsWith('cluster') || !group.nodes?.length) continue;
    const id = `group${group._gvid}`;
    const label = group.label || group.name;
    const closed = folded.includes(id);
    const nodes = [];
    if (closed) graph.nodes.push({name:id,attributes:{id,label:`+  ${label} (${group.nodes.length})`}});
    else graph.subgraphs.push({name:`cluster_${id}`,nodes,
      graphAttributes:{id,label:`-  ${label}`,style:'rounded',margin:10,labeljust:'l'}});
    for (const n of group.nodes) {
      if (owners.has(n)) throw Error('Use separate, non-nested clusters.');
      owners.set(n,nodes);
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
      const {file,line='1',open='review'} = node;
      links[id] = {file,line,open};
      label = `${file.split('/').pop()}:${line}\\n${label}`;
    }
    (owners.get(n) ?? graph.nodes).push({name:id,attributes:{id,label}});
  }
  for (const edge of edges) {
    const tail = names.get(edge.tail), head = names.get(edge.head);
    if (tail === head && tail.startsWith('group')) continue;
    graph.edges.push({tail,head,attributes:{label:edge.label || ''}});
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
