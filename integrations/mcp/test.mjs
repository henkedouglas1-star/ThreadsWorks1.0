import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { generateKeyPair, SignJWT } from 'jose';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from './server.mjs';

const origin = 'https://example.test', issuer = 'https://issuer.test';
const { privateKey, publicKey } = await generateKeyPair('RS256');
const sign = (sub, changes = {}) => new SignJWT({
  sub, client_id: 'client', scope: 'drafts:read drafts:write', jti: randomUUID(),
  exp: Math.floor(Date.now()/1000)+60, aud: origin+'/mcp', ...changes
}).setIssuedAt().setIssuer(issuer).setProtectedHeader({ alg:'RS256', typ:'at+jwt' }).sign(privateKey);

async function start(t, enabled = true) {
  const data = new Map();
  const store = {
    async list(uid) { return [...data.values()]; }, // Deliberately includes foreign rows.
    async saveOnce(uid, key, text) {
      const id = uid + ':' + key;
      if (data.has(id) && data.get(id).text !== text) throw new Error('private detail');
      data.set(id, { id, text, status:'Draft', userId:uid, updatedAt:'2026-01-01' });
      return id;
    }
  };
  const resolveGrant = async p => p.sub === 'revoked' ? null :
    { uid:p.sub, scopes:p.sub === 'reader' ? ['drafts:read'] : ['drafts:read','drafts:write'] };
  const listener = createApp({ enabled, origin, issuer, keys:publicKey, resolveGrant, store }).listen(0,'127.0.0.1');
  await once(listener,'listening');
  t.after(() => listener.close());
  const url = new URL('http://127.0.0.1:'+listener.address().port+'/mcp');
  async function client(sub, claims) {
    const c = new Client({name:'test',version:'1'});
    await c.connect(new StreamableHTTPClientTransport(url, {
      requestInit:{ headers:{ Authorization:'Bearer '+await sign(sub,claims) } }
    }));
    t.after(() => c.close());
    return c;
  }
  return { url, client, data };
}

test('disabled endpoint', async t => {
  assert.equal((await fetch((await start(t,false)).url)).status,404);
});
test('discovery, bearer checks and origin policy', async t => {
  const {url} = await start(t);
  const r = await fetch(url);
  assert.equal(r.status,401);
  assert.match(r.headers.get('www-authenticate'),/oauth-protected-resource/);
  const m = await fetch(new URL('/.well-known/oauth-protected-resource/mcp',url));
  assert.equal((await m.json()).resource,origin+'/mcp');
  for (const token of ['bad',await sign('a',{exp:1}),await sign('a',{aud:issuer}),await sign('revoked'),await sign('a',{scope:'publish'})])
    assert.equal((await fetch(url,{headers:{Authorization:'Bearer '+token}})).status,401);
  assert.equal((await fetch(url,{headers:{Origin:issuer}})).status,403);
});
test('MCP initialize, discovery, save, retry, list and owner separation', async t => {
  const {client,data} = await start(t);
  const a = await client('alice'), b = await client('bob');
  assert.deepEqual((await a.listTools()).tools.map(x=>x.name).sort(),['list_drafts','save_draft']);
  const save = text => a.callTool({name:'save_draft',arguments:{requestId:key,text}});
  const key = randomUUID();
  const saved = await save('first');
  assert.ok(saved.structuredContent?.id,JSON.stringify(saved));
  assert.deepEqual(await save('first'),saved);
  for(const text of ['different',' ','x'.repeat(501)]) {
    const result = await save(text);
    assert.equal(result.isError,true);
    assert.ok(!JSON.stringify(result).includes('private detail'));
  }
  assert.equal(data.size,1);
  const list = async c => (await c.callTool({name:'list_drafts',arguments:{}})).structuredContent.drafts;
  assert.deepEqual((await list(a)).map(x=>x.text),['first']);
  assert.deepEqual(await list(b),[]);
});
test('grant and token independently restrict writes',async t => {
  const {client,data} = await start(t);
  for (const c of [await client('reader'),await client('a',{scope:'drafts:read'})]) {
    assert.deepEqual((await c.listTools()).tools.map(x=>x.name),['list_drafts']);
    assert.equal((await c.callTool({name:'save_draft',arguments:{text:'no',requestId:randomUUID()}})).isError,true);
  }
  assert.equal(data.size,0);
});
