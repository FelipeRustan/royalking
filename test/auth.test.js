'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {server} = require('../server');

test('cadastro exige confirmação e conta criada pode entrar novamente', async t => {
  server.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => {server.close(resolve); server.closeAllConnections();}));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function post(path, body, cookie = '') {
    const res = await fetch(base + path, {method:'POST', headers:{'Content-Type':'application/json', cookie}, body: JSON.stringify(body)});
    return {status:res.status, data:await res.json(), cookie:res.headers.get('set-cookie')?.split(';')[0]};
  }
  const name='teste_cadastro', password='senha-segura-123';
  assert.equal((await post('/api/register', {name,password})).status, 400);
  const mismatch=await post('/api/register', {name,password,confirmPassword:'diferente'});
  assert.equal(mismatch.status,400);assert.match(mismatch.data.error,/senhas não coincidem/i);
  const register=await post('/api/register',{name,password,confirmPassword:password});
  assert.equal(register.status,201);assert.equal(register.data.authenticated,true);assert.ok(register.cookie);
  await post('/api/logout',{},register.cookie);
  assert.equal((await post('/api/login',{name,password:'incorreta'})).status,401);
  const login=await post('/api/login',{name,password});
  assert.equal(login.status,200);assert.equal(login.data.name,name);
  const session=await fetch(base+'/api/session',{headers:{cookie:login.cookie}});
  assert.deepEqual(await session.json(),{authenticated:true,name});
});
