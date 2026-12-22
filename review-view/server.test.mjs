import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import test from 'node:test';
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
  const select = (etag,shown,ranges)=>call(
    `review?${new URLSearchParams({file:'a',mode:'remaining',scope:'selection',ranges:JSON.stringify(ranges)})}`,
    etag,{method:'PUT',body:JSON.stringify(shown)});
  const saved = ()=>git('show',`${git('for-each-ref','--format=%(refname)','refs/review-runes').trim()}:a`);
  return {git,write,call,select,saved};
}
const row = line=>({additions:{first:line,last:line}});

test('reject a selection when equal text has been re-aligned under it',async t=>{
  const head = 'z\nx\ny\nx\n';
  const {write,call,select,saved} = await setup(t,'z\n',head);
  const first = await select((await call('review')).etag,null,row(4));
  assert.equal(first.status,200);
  write(head+'unrelated\n');
  await call('diff',(await call('review')).etag);
  write(head);
  const {etag} = await call('review');
  assert.equal(etag,first.etag);
  assert.equal((await select(etag,first.progress,row(3))).status,412);
  assert.equal(saved(),'z\nx\n');
  const [[,shown]] = (await call('diff',etag)).progress;
  assert.equal((await select(etag,shown,row(3))).status,200);
  assert.equal(saved(),'z\nx\ny\n');
});

test('reviews with the same content keep their own marks',async t=>{
  const {git,call,select} = await setup(t,'z\n','z\nx\ny\nx\n');
  const topic = await select((await call('review')).etag,null,row(2));
  git('switch','-c','other');
  const other = await select((await call('review')).etag,null,row(4));
  assert.equal(other.status,200);
  assert.notDeepEqual(other.progress,topic.progress);
  git('switch','topic');
  assert.deepEqual((await call('diff',topic.etag)).progress,[['a',topic.progress]]);
});

test('a refreshed diff replaces the cached one when Git aligns it differently',async t=>{
  const {git,call,select,saved} = await setup(t,'u\nx\nx\nx\n','x\nx\nx\nu\n');
  const {etag} = await call('review');
  git('config','diff.algorithm','myers');
  await call('diff',etag);
  git('config','diff.algorithm','patience');
  await call('diff',etag);
  assert.equal((await select(etag,null,{additions:{first:1,last:4}})).status,200);
  assert.equal(saved(),'x\nx\nx\nu\nx\nx\nx\n');
});

test('reject a selection that would join rows without a final newline',async t=>{
  const {call,select} = await setup(t,'old','new');
  const {etag} = await call('review');
  assert.equal((await select(etag,null,row(1))).status,400);
  assert.equal((await call('review')).etag,etag);
  assert.equal((await select(etag,null,{...row(1),deletions:{first:1,last:1}})).status,200);
});
