const {createServer} = require('node:http');
const {randomUUID,createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {build} = require('esbuild');
const {review} = require('../review-staging/review');
const {extractFunctions} = require('./functions');
const {project,reconcile} = require('./changes.mjs');

function diagrams(cwd) {
  const dir = path.join(cwd,'.vscode','semantic-views');
  if (!fs.existsSync(dir)) return [];
  if (!fs.realpathSync(dir).startsWith(cwd + path.sep)) throw Error('Diagram directory outside checkout.');
  return fs.readdirSync(dir,{withFileTypes:true})
    .filter(entry => entry.isFile() && /\.(svg|dot)$/.test(entry.name))
    .map(({name}) => {
      const ext = path.extname(name);
      return {title:ext === '.dot' ? name : path.basename(name,ext),
        [ext.slice(1)]:fs.readFileSync(path.join(dir,name),'utf8')};
    })
    .sort((a,b) => a.title.localeCompare(b.title));
}

const tag = r => `"${r.id}:${r.base}:${r.tip}:${r.head}:${r.version}:${r.engine}"`;
const snapshot = r => ({
  head:r.tip, ref:r.ref, engine:r.engine, remaining:r.files(r.head), reviewed:r.files(r.base)
});

function progress(r,state,file) {
  if (!state.remaining.includes(file) || !state.reviewed.includes(file)) return null;
  const partial = {remaining:r.changes(file,r.head),reviewed:r.changes(file,r.base)};
  const full = r.changes(file,r.head,r.base);
  if (project(full,partial)) return partial;
  return reconcile(full,partial,r.text(file,r.base),r.text(file,r.head),r.text(file)) ?? partial;
}

function mark(r, params) {
  const file = params.get('file');
  const mode = params.get('mode');
  const rev = mode === 'remaining' ? r.head : mode === 'reviewed' ? r.base : null;
  const scope = params.get('scope');
  if (scope === 'folder' && rev && file) {
    const remaining = new Set(r.files(r.head));
    const group = mode === 'remaining' ? [...remaining] : r.files(r.base).filter(path=>!remaining.has(path));
    return r.setFiles(group.filter(path=>path.startsWith(file+'/')),rev);
  }
  if (!rev || !r.files(rev).includes(file)) throw Error('No change in this view.');
  if (scope === 'file') return r.set(file,rev);
  if (scope === 'selection') {
    const ranges = JSON.parse(params.get('ranges'));
    if (!ranges || !Object.keys(ranges).length || !Object.entries(ranges).every(([side,range])=>
      ['additions','deletions'].includes(side) && Number.isSafeInteger(range?.first) &&
      range.first >= 1 && Number.isSafeInteger(range.last) && range.last >= range.first))
      throw Error('Invalid review selection.');
    const partial = progress(r,snapshot(r),file);
    let edits = partial?.[mode];
    if (!partial && mode === 'reviewed') {
      // The viewer reverses the displayed patch, not a fresh HEAD -> base diff.
      edits = r.changes(file,r.head,r.base).map(({oldIndex,newIndex,deletions,additions})=>
        ({oldIndex:newIndex,newIndex:oldIndex,deletions:additions,additions:deletions}));
    }
    return r.stageRanges(file,rev,ranges,{edits});
  }
  const side = params.get('side');
  const first = Number(params.get('first'));
  const last = Number(params.get('last'));
  if (!['lines','change'].includes(scope) || !['additions','deletions'].includes(side) ||
      !Number.isSafeInteger(first) || first < 1 || !Number.isSafeInteger(last) || last < first)
    throw Error('Select a change on one side of the diff.');
  r.stageRange(file,rev,first,scope === 'lines' ? last : undefined,side);
}

async function functionsFor(r, params) {
  const file = params.get('file');
  if (!file || file.includes('\0') || path.isAbsolute(file) || file.split('/').includes('..'))
    throw Error('Expected a repository-relative path.');
  const mode = params.get('mode') || 'full';
  if (!['remaining','reviewed','full'].includes(mode)) throw Error('Unknown view.');
  const from = mode === 'full' ? r.base : r.version;
  const to = mode === 'reviewed' ? r.base : r.head;
  const oldText = r.text(file, from);
  const newText = r.text(file, to);
  const [oldSpans, newSpans] = await Promise.all([
    extractFunctions(file, oldText),
    extractFunctions(file, newText)
  ]);
  return {oldSpans, newSpans};
}

async function documentFor(r, params) {
  const file = params.get('file');
  if (!file || file.includes('\0') || path.isAbsolute(file) || file.split('/').includes('..'))
    throw Error('Expected a repository-relative path.');
  const mode = params.get('mode');
  if (mode === 'source') {
    const contents = r.source(file);
    return {contents,functions:{oldSpans:[],newSpans:await extractFunctions(file,contents)}};
  }
  if (!['remaining','reviewed','full'].includes(mode)) throw Error('Unknown view.');
  const from = mode === 'full' ? r.base : r.version;
  const to = mode === 'reviewed' ? r.base : r.head;
  if (params.has('context')) {
    const oldContents = r.text(file,from);
    const newContents = r.text(file,to);
    const [oldSpans, newSpans] = await Promise.all([
      extractFunctions(file, oldContents),
      extractFunctions(file, newContents)
    ]);
    return {
      oldFile:{name:file,contents:oldContents},
      newFile:{name:file,contents:newContents},
      functions:{oldSpans,newSpans}
    };
  }
  return {patch:r.patch(file,to,3,from)};
}

async function start(cwd, base, {port = 0, prefix = `/${randomUUID()}/`} = {}) {
  cwd = fs.realpathSync(cwd);
  const open = engine => review(cwd,base,{worktree:true,engine});
  if (!open()) throw Error('Supply a base ref or configure .vscode/review.json.');
  const bundle = await build({
    absWorkingDir:__dirname, entryPoints:['app.js','style.css','dot.js'], bundle:true, splitting:true, format:'esm',
    loader:{'.woff':'dataurl','.woff2':'dataurl'},
    write:false, outdir:'assets', minify:true, target:'es2022'
  });
  const assets = new Map(bundle.outputFiles.map(f => [path.basename(f.path),f.contents]));
  assets.set('',fs.readFileSync(path.join(__dirname,'index.html')));
  assets.set('map',fs.readFileSync(path.join(__dirname,'../semantic-views/sidebar.html')));
  const server = createServer(async (req,res) => {
    const url = URL.parse(req.url,'http://localhost');
    if (!url) return res.writeHead(400).end();
    const {pathname,searchParams} = url;
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',pathname === `${prefix}map`
      ? "default-src 'none'; script-src 'nonce-semantic'; style-src 'unsafe-inline'"
      : pathname === `${prefix}dot.js` ? "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'"
      : "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src data:; connect-src 'self'; frame-src 'self'; img-src data:");
    if (!pathname.startsWith(prefix)) return res.writeHead(404).end();
    const route = pathname.slice(prefix.length);
    if (req.method === 'GET' && assets.has(route)) {
      const type = route === '' || route === 'map' ? 'text/html' : route === 'style.css' ? 'text/css' : 'text/javascript';
      return res.writeHead(200,{'Content-Type':`${type}; charset=utf-8`}).end(assets.get(route));
    }

    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json');
    const send = (status,value) => res.writeHead(status).end(JSON.stringify(value));
    try {
      if (req.method === 'GET' && route === 'diagrams') {
        const body = JSON.stringify(diagrams(cwd));
        const etag = `"${createHash('sha256').update(body).digest('hex')}"`;
        res.setHeader('ETag',etag);
        if (req.headers['if-none-match'] === etag) return res.writeHead(304).end();
        return res.end(body);
      }
      const r = open(req.headers['x-diff-engine']);
      if (!r) return send(409,{error:'The review was closed.'});
      if (req.method === 'GET' && route === 'review') {
        res.setHeader('ETag',tag(r));
        return send(200,snapshot(r));
      }
      if (req.headers['if-match'] !== tag(r)) return send(412,{error:'Review changed. Refresh before continuing.'});
      if (req.method === 'GET' && route === 'files')
        return send(200,r.directory(searchParams.get('folder') ?? ''));
      if (req.method === 'GET' && route === 'diff') {
        const state = snapshot(r);
        const partial = state.reviewed.filter(file => state.remaining.includes(file));
        return send(200,{patch:r.fullPatch(),files:[...r.allowed],root:r.directory(''),
          progress:partial.map(file => [file,progress(r,state,file)])});
      }
      if (req.method === 'GET' && route === 'file') return send(200,await documentFor(r,searchParams));
      if (req.method === 'GET' && route === 'functions') return send(200,await functionsFor(r,searchParams));
      if (req.method === 'PUT' && route === 'review') {
        mark(r,searchParams);
        res.setHeader('ETag',tag(r));
        const state = snapshot(r);
        return send(200,{...state,progress:progress(r,state,searchParams.get('file'))});
      }
      return send(404,{error:'Unknown route.'});
    } catch (error) {
      return send(error.code === 'STALE_REVIEW' ? 412 : 400,{error:error.message});
    }
  });
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(port,'127.0.0.1',resolve);
  });
  return {url:`http://127.0.0.1:${server.address().port}${prefix}`, close:() => server.close()};
}

exports.start = start;
if (require.main === module) {
  start(process.argv[2] || process.cwd(),process.argv[3]).then(({url}) => {
    process.stdout.write(`${url}\n`);
  }).catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
