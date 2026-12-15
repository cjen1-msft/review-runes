const v = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');

exports.activate = context => {
  context.subscriptions.push(v.window.registerWebviewViewProvider('semanticViews.map', {
    async resolveWebviewView(view) {
      const root = v.workspace.workspaceFolders?.[0]?.uri;
      const web = view.webview;
      if (!root) {
        web.html = 'Open a workspace to see its SVGs.';
        return;
      }
      const folder = '.vscode/semantic-views';
      const watcher = v.workspace.createFileSystemWatcher(new v.RelativePattern(root,`${folder}/*.svg`));
      view.onDidDispose(() => watcher.dispose());
      web.options = {enableScripts:true, localResourceRoots:[]};
      const workspace = await fs.realpath(root.fsPath);
      async function resolve(name) {
        const file = await fs.realpath(path.resolve(workspace,name));
        if (!file.startsWith(workspace + path.sep) || !(await fs.stat(file)).isFile())
          throw Error('Expected a file inside the workspace.');
        return file;
      }
      async function reload() {
        try {
          const files = await fs.readdir(path.join(workspace,folder)).catch(error => {
            if (error.code === 'ENOENT') return [];
            throw error;
          });
          const views = await Promise.all(files.filter(name=>name.endsWith('.svg')).sort().map(async name => ({
            title:path.basename(name,'.svg'), svg:await fs.readFile(await resolve(path.join(folder,name)),'utf8')
          })));
          if (!views.length) throw Error(`Add an SVG under ${folder}/.`);
          await web.postMessage({views});
        } catch (error) {
          await web.postMessage({error:error.message});
        }
      }
      watcher.onDidCreate(reload);
      watcher.onDidChange(reload);
      watcher.onDidDelete(reload);
      web.onDidReceiveMessage(async message => {
        if (message === 'ready') return reload();
        try {
          const step = message.target;
          const mode = step.open;
          if (!['source','review'].includes(mode) || !Number.isInteger(step.line) || step.line < 1)
            throw Error('Expected source or review and a positive line number.');
          const file = await resolve(step.file);
          if (mode === 'review') {
            if (!(await v.commands.getCommands()).includes('rs9001.open'))
              throw Error('Review Staging is not available for this workspace.');
            return await v.commands.executeCommand('rs9001.open',v.Uri.file(file),'remaining',step.line);
          }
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
