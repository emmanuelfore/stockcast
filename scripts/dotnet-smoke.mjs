import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const root=resolve(import.meta.dirname,'..'),temp=mkdtempSync(join(tmpdir(),'stockdisplay-net-'));
const executable=join(root,'.tools','dotnet','dotnet.exe');
const project=join(root,'backend','StockDisplay.Api');
const port=8097,base=`http://127.0.0.1:${port}`;
const child=spawn(executable,[join(project,'bin','Release','net10.0','StockDisplay.Api.dll')],{cwd:root,env:{...process.env,STOCKDISPLAY_DATA:temp,STOCKDISPLAY_URL:base,ASPNETCORE_ENVIRONMENT:'Production',DOTNET_CLI_HOME:join(root,'.tools'),NUGET_PACKAGES:join(root,'.tools','nuget')},stdio:['ignore','pipe','pipe']});
let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
const request=async(path,method='GET',data,cookie)=>{const r=await fetch(base+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});const type=r.headers.get('content-type')||'';return{status:r.status,data:type.includes('json')?await r.json():await r.text(),cookie:r.headers.get('set-cookie')}};
try{
  let ready=false;for(let i=0;i<60;i++){try{const r=await request('/api/health');if(r.status===200){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,500))}if(!ready)throw Error('Backend did not start: '+output);
  let r=await request('/api/auth/setup','POST',{password:'temporary-test-password-123'});if(r.status!==200)throw Error('Setup failed '+JSON.stringify(r));
  r=await request('/api/auth/login','POST',{password:'temporary-test-password-123'});if(r.status!==200)throw Error('Login failed '+JSON.stringify(r));const cookie=r.cookie.split(';')[0];
  r=await request('/api/products','GET',null,cookie);if(r.data.total!==60)throw Error('Expected 60 products');
  const first=(await request('/api/manifest')).data.products[0];if(!first)throw Error('Manifest empty');
  r=await request('/api/simulate','POST',{action:'sellout',id:first.id},cookie);if(r.status!==200)throw Error('Sellout failed');
  if((await request('/api/manifest')).data.products.some(p=>p.id===first.id))throw Error('Sold-out product remained on TV');
  r=await request('/api/simulate','POST',{action:'restock',id:first.id},cookie);if(r.status!==200)throw Error('Restock failed');
  r=await request(`/api/products?q=${encodeURIComponent(first.sku)}`,'GET',null,cookie);if(r.data.items[0].stock<5)throw Error('Restocked product still below threshold');
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/0V8AAAAASUVORK5CYII=';
  r=await request(`/api/products/${first.id}/image`,'POST',{data:png},cookie);if(r.status!==200)throw Error('Photo upload failed');
  r=await request(`/api/products?q=${encodeURIComponent(first.sku)}`,'GET',null,cookie);if(!r.data.items[0].image.endsWith('.png'))throw Error('Photo not updated');
  r=await request('/api/settings','PATCH',{template:'spotlight'},cookie);if(r.status!==200||r.data.template!=='spotlight')throw Error('Display template did not update');
  r=await request('/api/simulate','POST',{action:'disconnect'},cookie);if(r.status!==200||(await request('/api/manifest')).data.fresh!==false)throw Error('Disconnected display did not fall back');
  r=await request('/api/simulate','POST',{action:'reconnect'},cookie);if(r.status!==200||(await request('/api/manifest')).data.fresh!==true)throw Error('Display did not recover');
  r=await request('/api/sql/sources','GET',null,cookie);if(r.status!==200)throw Error('SQL source endpoint failed');
  r=await request('/api/sql/test','POST',{name:'test',host:'',database:'',integratedSecurity:true,timeoutSeconds:5},cookie);if(r.status!==400)throw Error('Invalid SQL config was accepted');
  r=await request('/admin');if(r.status!==200)throw Error('Admin page failed');
  r=await request('/admin/database-setup');if(r.status!==200)throw Error('Admin deep link failed');
  console.log('PASS: .NET startup, auth, 60 products, sellout/restock, photo, template, freshness recovery, SQL validation, admin page');
}finally{child.kill();await new Promise(r=>child.once('exit',r));try{rmSync(temp,{recursive:true,force:true})}catch{}}
