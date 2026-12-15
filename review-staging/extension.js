const v = require('vscode');
const path = require('node:path');

exports.activate = async context => {
  const root = v.workspace.workspaceFolders?.find(f => f.uri.fsPath === path.join(require('node:os').homedir(),'CCF-9001'))?.uri;
  if (!root) return;
  const r = require('./review').review(root.fsPath);
  const scm = v.scm.createSourceControl('rs9001','Review #9001',root);
  scm.inputBox.visible = false;
  const remaining = scm.createResourceGroup('remaining','Unreviewed');
  const reviewed = scm.createResourceGroup('reviewed','Reviewed');
  const changes = new v.EventEmitter();
  const relative = uri => path.relative(root.fsPath,uri.fsPath);
  const target = group => group === 'remaining' ? r.head : r.base;
  const left = (file,query) => v.Uri.joinPath(root,file).with({scheme:'rs9001left',query});
  context.subscriptions.push(scm,changes,
    v.workspace.registerTextDocumentContentProvider('rs9001left',{
      onDidChange:changes.event, provideTextDocumentContent:uri => r.text(relative(uri))
    }),
    v.workspace.registerTextDocumentContentProvider('rs9001right',{
      provideTextDocumentContent:uri => r.text(relative(uri),target(uri.query))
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
    context.subscriptions.push(v.commands.registerCommand('rs9001.'+name,run));
  }
  register('open',(uri = v.window.activeTextEditor?.document.uri, group = 'remaining', line) => {
    if (!uri || !r.allowed.has(relative(uri))) return v.window.showInformationMessage('Choose a file changed by #9001.');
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
    const {start,end,isEmpty} = editor.selection;
    const first = start.line + 1;
    const last = end.line + (end.character ? 1 : 0);
    const line = arg?.lineNumber ?? first;
    if (!isEmpty && line >= first && line <= last)
      r.stageRange(file,target(uri.query),first,last);
    else
      r.stageRange(file,target(uri.query),line);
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
  await v.commands.executeCommand('setContext','rs9001.active',true);
  if (!context.workspaceState.get('opened')) {
    await v.commands.executeCommand('workbench.view.scm');
    await v.commands.executeCommand('rs9001.open',v.Uri.joinPath(root,'src/node/history.h'));
    await context.workspaceState.update('opened',true);
  }
};
