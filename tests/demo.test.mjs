import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('demo stock out and restock update display manifest',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'stockdisplay-test-'));
  process.env.STOCKDISPLAY_DATA=dir;process.env.STOCKDISPLAY_PORT='0';
  const {server,db}=await import('../backend/server.mjs');
  await new Promise(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const call=async(path,method='GET',data,cookie)=>{
    const r=await fetch(base+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});
    return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')};
  };
  try{
    let a=await call('/api/auth/setup','POST',{password:'demonstration-password-123'});assert.equal(a.status,201);
    a=await call('/api/auth/login','POST',{password:'demonstration-password-123'});assert.equal(a.status,200);
    const cookie=a.cookie.split(';')[0];
    const list=await call('/api/products','GET',null,cookie);assert.equal(list.data.total,60);
    assert.equal((await fetch(base+'/admin')).status,200);
    assert.equal((await fetch(base+'/display')).status,200);
    const first=(await call('/api/manifest')).data.products[0];assert.ok(first);
    a=await call('/api/simulate','POST',{action:'sellout',id:first.id},cookie);assert.equal(a.status,200);
    assert.equal((await call('/api/manifest')).data.products.some(p=>p.id===first.id),false);
    a=await call('/api/simulate','POST',{action:'restock',id:first.id},cookie);assert.equal(a.status,200);
    const product=(await call(`/api/products?q=${encodeURIComponent(first.sku)}`,'GET',null,cookie)).data.items.find(p=>p.id===first.id);
    assert.ok(product.stock>0);
    const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/0V8AAAAASUVORK5CYII=';
    a=await call(`/api/products/${first.id}/image`,'POST',{data:png},cookie);assert.equal(a.status,200);
    assert.ok((await call(`/api/products?q=${encodeURIComponent(first.sku)}`,'GET',null,cookie)).data.items[0].image.endsWith('.png'));
    a=await call('/api/simulate','POST',{action:'disconnect'},cookie);assert.equal(a.status,200);
    assert.equal((await call('/api/manifest')).data.fresh,false);
    a=await call('/api/settings','PATCH',{maxAgeSeconds:15},cookie);assert.equal(a.status,200);
  }finally{await new Promise(resolve=>server.close(resolve));db.close();rmSync(dir,{recursive:true,force:true})}
});
