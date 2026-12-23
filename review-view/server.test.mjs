import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import test from 'node:test';
import {partsFor,patchBlocks,rowsFor} from './changes.mjs';
import {start} from './server.js';

async function setup(t,base,head) {
  const cwd = fs.mkdtempSync('/tmp/runes-server-');
  const git = (...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:'pipe'});
  const write = text=>fs.writeFileSync(`${cwd}/a`,text);
  git('init','-b','main');
  write(base);
  git('add','a');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','--no-gpg-sign','-m','base');
  git('switch','-c','topic');
  write(head);
  const server = await start(cwd,'main');
  t.after(()=>{
    server.close();
    fs.rmSync(cwd,{recursive:true});
  });
  const call = async (route,etag,options)=>{
    const response = await fetch(server.url+route,{...options,headers:{'If-Match':etag}});
    return {status:response.status,etag:response.headers.get('etag'),...await response.json()};
  };
  const load = async etag=>{
    const {patch,progress} = await call('diff',etag);
    return [patchBlocks(patch),progress[0]?.[1] ?? null];
  };
  const select = (etag,shown,ranges)=>call(
    `review?${new URLSearchParams({file:'a',mode:'remaining',scope:'selection',ranges:JSON.stringify(ranges)})}`,
    etag,{method:'PUT',body:JSON.stringify(shown)});
  const saved = ()=>git('show',`${git('for-each-ref','--format=%(refname)','refs/review-runes').trim()}:a`);
  return {git,write,call,load,select,saved};
}
const row = line=>({additions:{first:line,last:line}});

test('reject a selection when equal text has been re-aligned under it',async t=>{
  const head = 'z\nx\ny\nx\n';
  const {write,call,load,select,saved} = await setup(t,'z\n',head);
  const before = await call('review');
  const [blocks] = await load(before.etag);
  const first = await select(before.etag,[blocks,null],row(4));
  assert.equal(first.status,200);
  write(head+'unrelated\n');
  await load((await call('review')).etag);
  write(head);
  const {etag} = await call('review');
  assert.equal(etag,first.etag);
  assert.equal((await select(etag,[blocks,first.progress],row(3))).status,412);
  assert.equal(saved(),'z\nx\n');
  assert.equal((await select(etag,await load(etag),row(3))).status,200);
  assert.equal(saved(),'z\nx\ny\n');
});

test('reviews with the same content keep their own marks',async t=>{
  const {git,call,load,select} = await setup(t,'z\n','z\nx\ny\nx\n');
  const mark = async line=>{
    const {etag} = await call('review');
    const shown = await load(etag);
    const saved = await select(etag,shown,row(line));
    assert.equal(saved.status,200);
    return [shown[0],saved.progress];
  };
  const topic = await mark(2);
  git('switch','-c','other');
  assert.notDeepEqual(await mark(4),topic);
  git('switch','topic');
  assert.deepEqual(await load((await call('review')).etag),topic);
});

test('a refreshed diff replaces the old one, and pages still showing it cannot save',async t=>{
  const {git,call,load,select,saved} = await setup(t,'u\nx\nx\nx\n','x\nx\nx\nu\n');
  const {etag} = await call('review');
  git('config','diff.algorithm','myers');
  const old = await load(etag);
  git('config','diff.algorithm','patience');
  const shown = await load(etag);
  const all = {additions:{first:1,last:4}};
  assert.equal((await select(etag,old,all)).status,412);
  assert.equal((await select(etag,shown,all)).status,200);
  assert.equal(saved(),'x\nx\nx\nu\nx\nx\nx\n');
});

test('reject a selection that would join rows without a final newline',async t=>{
  const {call,load,select} = await setup(t,'old','new');
  const {etag} = await call('review');
  const shown = await load(etag);
  assert.equal((await select(etag,shown,row(1))).status,400);
  assert.equal((await call('review')).etag,etag);
  assert.equal((await select(etag,shown,{...row(1),deletions:{first:1,last:1}})).status,200);
});

test('editing a reviewed line reopens only that line',async t=>{
  const {write,call,load,select,saved} = await setup(t,'a\nb\nc\nd\n','a\nB1\nB2\nc\nD\n');
  const first = await call('review');
  assert.equal((await select(first.etag,await load(first.etag),{deletions:{first:2,last:2},additions:{first:2,last:3}})).status,200);
  write('a\nB1\nedited\nc\nD\n');
  const {etag} = await call('review');
  const shown = await load(etag);
  const done = ([full,partial])=>rowsFor(full,partsFor(full,partial,false));
  assert.deepEqual(done(shown),[{deletions:[true],additions:[true,false]},{deletions:[false],additions:[false]}]);
  assert.equal(saved(),'a\nB1\nB2\nc\nd\n');
  // Ranges use the coordinates of the marks on screen.
  const {edit} = partsFor(...shown,false).find(p=>p.mode === 'remaining' && p.newIndex === 2);
  const next = await select(etag,shown,row(edit.newIndex+1));
  assert.equal(next.status,200);
  assert.equal(saved(),'a\nB1\nedited\nc\nd\n');
  assert.deepEqual(await load(next.etag),[shown[0],next.progress]);
});

test('restart at the previous URL, or on a new port when it is taken',async t=>{
  const {git} = await setup(t,'a\n','b\n');
  const cwd = git('rev-parse','--show-toplevel').trim();
  const run = async previous=>{
    const child = spawn(process.execPath,[new URL('server.js',import.meta.url).pathname,cwd,'main',previous]);
    t.after(()=>child.kill());
    const [url] = await once(child.stdout.setEncoding('utf8'),'data');
    return {url:url.trim(),stop:async ()=>{
      child.kill();
      await once(child,'exit');
    }};
  };
  const first = await run('');
  await first.stop();
  const second = await run(first.url);
  assert.equal(second.url,first.url);
  assert.equal((await fetch(`${second.url}review`)).status,200);
  const third = await run(first.url);
  assert.notEqual(new URL(third.url).port,new URL(first.url).port);
  assert.equal(new URL(third.url).pathname,new URL(first.url).pathname);
});
