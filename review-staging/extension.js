const v = require('vscode');
const path = require('node:path');

exports.activate = context => {
  const root = v.workspace.workspaceFolders?.[0]?.uri;
  if (root?.scheme !== 'file') return;
  const config = '.vscode/review.json';
  const watcher = v.workspace.createFileSystemWatcher(new v.RelativePattern(root,config));
  const session = [];
  function stop() {
    for (const item of session.splice(0)) item.dispose();
  }
  function reload() {
    stop();
    try {
      const r = require('./review').review(root.fsPath);
      if (r) start(session,root,r);
    } catch (error) {
      stop();
      v.window.showErrorMessage(`Review Staging (${config}): ${error.message}`);
    }
    return v.commands.executeCommand('setContext','rs9001.active',session.length > 0);
  }
  context.subscriptions.push(watcher,{dispose:stop});
  watcher.onDidCreate(reload);
  watcher.onDidChange(reload);
  watcher.onDidDelete(reload);
  const git = v.extensions.getExtension('vscode.git');
  if (git) git.activate().then(extension => {
    if (!extension.enabled) return;
    const api = extension.getAPI(1);
    function watch(repo) {
      if (repo.rootUri.fsPath !== root.fsPath) return;
      const identity = () => JSON.stringify([repo.state.HEAD?.name,repo.state.HEAD?.commit]);
      let last = identity();
      context.subscriptions.push(repo.state.onDidChange(() => {
        const next = identity();
        if (next === last) return;
        last = next;
        reload();
      }));
    }
    api.repositories.forEach(watch);
    context.subscriptions.push(api.onDidOpenRepository(watch));
  }, error => v.window.showWarningMessage(`Review Staging: Git auto-refresh unavailable: ${error.message}`));
  return reload();
};

function start(session,root,r) {
  const scm = v.scm.createSourceControl('rs9001',`Review ${r.ref}...${r.head.slice(0,8)}`,root);
  session.push(scm);
  scm.inputBox.visible = false;
  const remaining = scm.createResourceGroup('remaining','Unreviewed');
  const reviewed = scm.createResourceGroup('reviewed','Reviewed');
  const changes = new v.EventEmitter();
  const snapshot = `${r.id}-${r.base}-${r.head}:`;
  function relative(uri) {
    if (uri.scheme.startsWith('rs9001') && !uri.query.startsWith(snapshot))
      throw Error('This diff belongs to another review. Reopen it from Source Control.');
    return path.relative(root.fsPath,uri.fsPath).split(path.sep).join('/');
  }
  const target = group => group === 'remaining' ? r.head : r.base;
  const left = (file,group) => v.Uri.joinPath(root,file).with({scheme:'rs9001left',query:snapshot+group});
  session.push(changes,
    v.workspace.registerTextDocumentContentProvider('rs9001left',{
      onDidChange:changes.event, provideTextDocumentContent:uri => r.text(relative(uri))
    }),
    v.workspace.registerTextDocumentContentProvider('rs9001right',{
      provideTextDocumentContent:uri => r.text(relative(uri),target(uri.query.slice(snapshot.length)))
    }));
  scm.quickDiffProvider = {
    provideOriginalResource:uri => r.allowed.has(relative(uri)) ? left(relative(uri),'source') : undefined
  };
  function refresh(file) {
    for (const group of [remaining,reviewed]) {
      group.resourceStates = r.files(target(group.id)).map(name => {
        const resourceUri = v.Uri.joinPath(root,name);
        return {resourceUri, command:{command:'rs9001.open',title:'Open Diff',arguments:[resourceUri,group.id]}};
      });
    }
    scm.count = remaining.resourceStates.length;
    if (file) for (const key of ['remaining','reviewed','source']) changes.fire(left(file,key));
  }
  function register(name,run) {
    session.push(v.commands.registerCommand('rs9001.'+name,run));
  }
  register('open',(uri = v.window.activeTextEditor?.document.uri, group = 'remaining', line) => {
    if (!uri || !r.allowed.has(relative(uri))) return v.window.showInformationMessage('Choose a file changed in this review.');
    const original = left(relative(uri),group);
    const label = group === 'remaining' ? 'Unreviewed' : 'Reviewed (reverse diff)';
    const options = line ? {selection:new v.Range(line-1,0,line-1,0),preview:true} : {};
    return v.commands.executeCommand('vscode.diff',original,original.with({scheme:'rs9001right'}),`${path.basename(uri.path)} - ${label}`,options);
  });
  register('range',arg => {
    const editor = v.window.activeTextEditor;
    const uri = editor?.document.uri;
    if (uri?.scheme !== 'rs9001right') throw Error('Focus the review diff first.');
    const file = relative(uri);
    const rev = target(uri.query.slice(snapshot.length));
    const {start,end,isEmpty} = editor.selection;
    const first = start.line + 1;
    const last = end.line + (end.character ? 1 : 0);
    const line = arg?.lineNumber ?? first;
    if (!isEmpty && line >= first && line <= last)
      r.stageRange(file,rev,first,last);
    else
      r.stageRange(file,rev,line);
    refresh(file);
  });
  for (const [action,group] of [['mark','remaining'],['undo','reviewed']]) {
    register(action,arg => {
      const file = relative(arg.originalUri || arg.resourceUri);
      if (arg.originalUri) {
        const uri = left(file,group).toString();
        const doc = v.workspace.textDocuments.find(d => d.uri.toString() === uri);
        if (!doc || doc.getText() !== r.text(file) || typeof arg.originalWithModifiedChanges !== 'string')
          throw Error('Review diff out of date. Reopen it before staging.');
        r.set(file,target(group),arg.originalWithModifiedChanges);
      } else {
        r.set(file,target(group));
      }
      refresh(file);
    });
  }
  refresh();
}
