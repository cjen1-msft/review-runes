const v = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');

exports.activate = context => {
  context.subscriptions.push(v.window.registerWebviewViewProvider('semanticViews.map', {
    async resolveWebviewView(view) {
      const root = v.workspace.workspaceFolders?.[0]?.uri;
      const web = view.webview;
      if (!root) {
        web.html = 'Open a workspace to see its walkthroughs.';
        return;
      }
      const config = '.vscode/semantic-views.json';
      const watcher = v.workspace.createFileSystemWatcher(new v.RelativePattern(root,config));
      view.onDidDispose(() => watcher.dispose());
      web.options = {enableScripts:true, localResourceRoots:[]};
      let views;
      async function reload() {
        try {
          const data = JSON.parse(await fs.readFile(v.Uri.joinPath(root,config).fsPath,'utf8'));
          if (!Array.isArray(data) || !data.length || !data.every(view =>
            typeof view.title === 'string' && Array.isArray(view.steps) && view.steps.length &&
            view.steps.every(s => typeof s.label === 'string' && typeof s.file === 'string' &&
              Number.isInteger(s.line) && s.line > 0)))
            throw Error('Expected views with title and steps containing label, file and line.');
          views = data;
          await web.postMessage({views});
        } catch (error) {
          views = undefined;
          await web.postMessage({error:error.code === 'ENOENT' ? `Add ${config} to the workspace.` : error.message});
        }
      }
      watcher.onDidCreate(reload);
      watcher.onDidChange(reload);
      watcher.onDidDelete(reload);
      web.onDidReceiveMessage(async message => {
        if (message === 'ready') return reload();
        try {
          const step = views[message.view].steps[message.step];
          const file = await fs.realpath(path.resolve(root.fsPath,step.file));
          if (!file.startsWith(await fs.realpath(root.fsPath) + path.sep))
            throw Error('Walkthrough targets must be inside the workspace.');
          const doc = await v.workspace.openTextDocument(v.Uri.file(file));
          if (step.line > doc.lineCount) throw Error(`Stale location: ${step.file}:${step.line}`);
          const selection = doc.lineAt(step.line-1).range;
          const editor = await v.window.showTextDocument(doc,{selection,preview:true,preserveFocus:true});
          editor.revealRange(selection,v.TextEditorRevealType.InCenter);
        } catch (error) {
          v.window.showErrorMessage(`Semantic Views: ${error.message}`);
        }
      });
      web.html = await fs.readFile(context.asAbsolutePath('sidebar.html'),'utf8');
    }
  }));
};
