import http from 'node:http';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join, extname, resolve, sep } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { openStore } from './store.mjs';
import { eligible, rotation } from './engine.mjs';

const root=resolve(import.meta.dirname,'..');
const dataDir=resolve(process.env.STOCKDISPLAY_DATA || join(root,'data'));
export const {db,imageDir,getSetting,setSetting}=openStore(dataDir);
const port=Number(process.env.STOCKDISPLAY_PORT||8080);
const host=process.env.STOCKDISPLAY_HOST||'127.0.0.1';
const clients=new Set(), sessions=new Map();
let manifestCache=null,manifestAt=0;
const json=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(obj));};
const event=(type,payload={})=>{manifestCache=null;const msg=`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;for(const res of clients){try{res.write(msg)}catch{clients.delete(res)}}};
const log=(type,productId=null,detail='')=>db.prepare('INSERT INTO events(at,type,product_id,detail) VALUES(?,?,?,?)').run(new Date().toISOString(),type,productId,detail);
const settings=()=>({storeName:getSetting('storeName'),currency:getSetting('currency'),threshold:Number(getSetting('threshold')),maxAgeSeconds:Number(getSetting('maxAgeSeconds')),template:getSetting('template'),mode:getSetting('mode'),connected:getSetting('connected')==='true',inventoryAt:getSetting('inventoryAt')});
const products=()=>db.prepare("SELECT * FROM products WHERE source=? ORDER BY id").all(getSetting('mode')).map(p=>({...p,sizes:JSON.parse(p.sizes||'[]')}));
const manifest=()=>{const s=settings(), now=Date.now(), fresh=s.connected&&now-new Date(s.inventoryAt).getTime()<=s.maxAgeSeconds*1000;
  if(manifestCache&&now-manifestAt<60000&&manifestCache.fresh===fresh)return manifestCache;
  const all=products();const available=fresh?all.filter(p=>eligible(p,now,s.inventoryAt,s.maxAgeSeconds,s.threshold)):[];
  manifestAt=now;manifestCache={settings:s,fresh,generatedAt:new Date().toISOString(),products:rotation(available,6,now),eligibleCount:available.length};return manifestCache;};
function authorized(req){const token=/session=([^;]+)/.exec(req.headers.cookie||'')?.[1];return token&&sessions.get(token)>Date.now();}
function body(req){return new Promise((resolve,reject)=>{let raw='';req.on('data',b=>{raw+=b;if(raw.length>8_000_000){reject(Error('Request too large'));req.destroy()}});req.on('end',()=>{try{resolve(raw?JSON.parse(raw):{})}catch{reject(Error('Invalid JSON'))}});req.on('error',reject)})}
function serve(res,file,type){try{const bytes=readFileSync(file);res.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length,'X-Content-Type-Options':'nosniff','Cache-Control':type==='image/svg+xml'?'public, max-age=3600':'no-cache'});res.end(bytes)}catch{json(res,404,{error:'Not found'})}}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'};
function withProduct(id){return db.prepare('SELECT * FROM products WHERE id=? AND source=?').get(Number(id),getSetting('mode'))}

export const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,`http://${req.headers.host||'localhost'}`), path=url.pathname;
    if(req.method==='GET' && path==='/api/health')return json(res,200,{ok:true,version:'0.1.0',mode:getSetting('mode')});
    if(req.method==='GET' && path==='/api/manifest')return json(res,200,manifest());
    if(req.method==='GET' && path==='/api/events'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write(': connected\n\n');clients.add(res);req.on('close',()=>clients.delete(res));return;
    }
    if(req.method==='GET' && path.startsWith('/images/')){
      const name=decodeURIComponent(path.slice(8));if(!/^[a-zA-Z0-9_-]+\.(svg|png|jpg|jpeg|webp)$/.test(name))return json(res,400,{error:'Invalid image path'});
      return serve(res,join(imageDir,name),mime[extname(name)]);
    }
    if(req.method==='GET' && /^\/brand\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|svg|webp)$/.test(path)){
      return serve(res,join(root,'frontend',path.slice(1)),mime[extname(path)]);
    }
    if(req.method==='GET' && (path==='/'||path==='/admin'||path==='/display'))return serve(res,join(root,'frontend',path==='/display'?'display.html':'admin.html'),mime['.html']);
    if(req.method==='GET' && /^\/(admin|display)\.(js|css)$/.test(path))return serve(res,join(root,'frontend',path.slice(1)),mime[extname(path)]);
    if(path==='/api/auth/status'&&req.method==='GET')return json(res,200,{setup:db.prepare('SELECT COUNT(*) n FROM users').get().n===0,authenticated:!!authorized(req)});
    if(path==='/api/auth/setup'&&req.method==='POST'){
      if(db.prepare('SELECT COUNT(*) n FROM users').get().n)return json(res,409,{error:'Already configured'});
      const b=await body(req);if(typeof b.password!=='string'||b.password.length<12)return json(res,400,{error:'Password must be at least 12 characters'});
      const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO users(username,password_hash,salt) VALUES(?,?,?)').run('admin',scryptSync(b.password,salt,64).toString('hex'),salt);log('admin_setup');return json(res,201,{ok:true});
    }
    if(path==='/api/auth/login'&&req.method==='POST'){
      const b=await body(req),u=db.prepare('SELECT * FROM users WHERE username=?').get('admin');
      if(!u||typeof b.password!=='string')return json(res,401,{error:'Invalid credentials'});
      const candidate=scryptSync(b.password,u.salt,64),correct=Buffer.from(u.password_hash,'hex');
      if(!timingSafeEqual(candidate,correct))return json(res,401,{error:'Invalid credentials'});
      const token=randomBytes(32).toString('hex');sessions.set(token,Date.now()+12*3600_000);
      res.setHeader('Set-Cookie',`session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);return json(res,200,{ok:true});
    }
    if(path==='/api/auth/logout'&&req.method==='POST'){const token=/session=([^;]+)/.exec(req.headers.cookie||'')?.[1];sessions.delete(token);res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(res,200,{ok:true})}
    if(path.startsWith('/api/')&&!authorized(req))return json(res,401,{error:'Sign in required'});
    if(path==='/api/dashboard'&&req.method==='GET'){
      const all=products(),s=settings(),now=Date.now(),valid=all.filter(p=>eligible(p,now,s.inventoryAt,s.maxAgeSeconds,s.threshold));
      return json(res,200,{settings:s,stats:{total:all.length,inStock:all.filter(p=>p.stock>0).length,outOfStock:all.filter(p=>p.stock===0).length,lowStock:all.filter(p=>p.stock>0&&p.stock<=10).length,withImages:all.filter(p=>p.image).length,eligible:s.connected?valid.length:0,featured:all.filter(p=>p.featured).length},recent:db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 12').all()});
    }
    if(path==='/api/products'&&req.method==='GET'){
      let all=products();const q=(url.searchParams.get('q')||'').toLowerCase();if(q)all=all.filter(p=>(p.name+' '+p.sku+' '+p.category).toLowerCase().includes(q));
      const page=Math.max(1,Number(url.searchParams.get('page')||1)),size=24;return json(res,200,{items:all.slice((page-1)*size,page*size),total:all.length,page,pages:Math.ceil(all.length/size)});
    }
    if(path==='/api/settings'&&req.method==='GET')return json(res,200,settings());
    if(path==='/api/settings'&&req.method==='PATCH'){
      const b=await body(req);for(const [k,v] of Object.entries(b)){
        if(k==='storeName'&&typeof v==='string'&&v.length<=80)setSetting(k,v.trim());
        if(k==='currency'&&/^[A-Z]{3}$/.test(v))setSetting(k,v);
        if(k==='threshold'&&Number.isInteger(v)&&v>=1&&v<=1000)setSetting(k,v);
        if(k==='maxAgeSeconds'&&Number.isInteger(v)&&v>=15&&v<=3600)setSetting(k,v);
        if(k==='template'&&['auto','grid','spotlight','collection','new'].includes(v))setSetting(k,v);
      }event('refresh');return json(res,200,settings());
    }
    if(path==='/api/simulate'&&req.method==='POST'){
      if(getSetting('mode')!=='demo')return json(res,409,{error:'Demo mode only'});
      const b=await body(req),action=b.action,p=withProduct(b.id);
      if(action==='disconnect'||action==='reconnect'){
        setSetting('connected',action==='reconnect');if(action==='reconnect')setSetting('inventoryAt',new Date().toISOString());log(action);event('refresh');return json(res,200,{ok:true});
      }
      if(action==='reset'){db.exec("DELETE FROM products WHERE source='demo'");openStore(dataDir);setSetting('connected','true');setSetting('inventoryAt',new Date().toISOString());event('refresh');return json(res,200,{ok:true});}
      if(action==='new'){
        const id=`SD-NEW-${Date.now()}`;db.prepare(`INSERT INTO products(source,external_id,name,sku,category,color,sizes,price_cents,stock,image,featured,priority,is_new,updated_at) VALUES('demo',?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,'New Arrival / Studio Jacket',id,'Jackets','Stone','["S","M","L"]',5900,35,'/images/SD-0006.svg',1,30,1,new Date().toISOString());log('new_arrival');setSetting('inventoryAt',new Date().toISOString());event('refresh');return json(res,201,{ok:true});
      }
      if(!p)return json(res,404,{error:'Product not found'});
      const old=p.stock;let stock=old,price=p.price_cents;
      if(action==='sellout')stock=0;else if(action==='sale')stock=Math.max(0,old-(Number.isInteger(b.amount)?Math.max(1,b.amount):1));
      else if(action==='restock')stock=old+(Number.isInteger(b.amount)?Math.max(1,b.amount):25);
      else if(action==='price')price=Number.isInteger(b.priceCents)&&b.priceCents>=0?b.priceCents:p.price_cents+500;
      else return json(res,400,{error:'Invalid action'});
      db.prepare('UPDATE products SET stock=?,price_cents=?,restocked_at=?,updated_at=? WHERE id=?').run(stock,price,old===0&&stock>0?new Date().toISOString():p.restocked_at,new Date().toISOString(),p.id);
      setSetting('inventoryAt',new Date().toISOString());log(action,p.id,`${old} → ${stock}`);event('refresh',{productId:p.id});return json(res,200,{ok:true,stock,priceCents:price});
    }
    if(/^\/api\/products\/\d+\/advertising$/.test(path)&&req.method==='PATCH'){
      const p=withProduct(path.split('/')[3]);if(!p)return json(res,404,{error:'Product not found'});const b=await body(req);
      db.prepare('UPDATE products SET enabled=?,featured=?,priority=? WHERE id=?').run(typeof b.enabled==='boolean'?Number(b.enabled):p.enabled,typeof b.featured==='boolean'?Number(b.featured):p.featured,Number.isInteger(b.priority)?Math.max(-50,Math.min(100,b.priority)):p.priority,p.id);log('advertising_updated',p.id);event('refresh');return json(res,200,{ok:true});
    }
    if(/^\/api\/products\/\d+\/image$/.test(path)&&req.method==='POST'){
      const p=withProduct(path.split('/')[3]);if(!p)return json(res,404,{error:'Product not found'});const b=await body(req);
      const m=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(b.data||'');if(!m)return json(res,400,{error:'Use PNG, JPEG or WebP'});
      const bytes=Buffer.from(m[2],'base64');if(bytes.length<12||bytes.length>5_000_000)return json(res,400,{error:'Image size must be under 5 MB'});
      const valid=m[1]==='png'?bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):m[1]==='jpeg'?bytes[0]===255&&bytes[1]===216:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
      if(!valid)return json(res,400,{error:'Invalid image contents'});
      const ext=m[1]==='jpeg'?'jpg':m[1],name=`product-${p.id}-${Date.now()}.${ext}`;const {writeFileSync}=await import('node:fs');writeFileSync(join(imageDir,name),bytes,{flag:'wx'});
      db.prepare('UPDATE products SET image=? WHERE id=?').run(`/images/${name}`,p.id);log('image_updated',p.id);event('refresh');return json(res,200,{image:`/images/${name}`});
    }
    return json(res,404,{error:'Not found'});
  }catch(e){console.error(e);if(!res.headersSent)json(res,500,{error:'Request failed'});else res.end()}
});
setInterval(()=>{for(const res of clients)try{res.write(': heartbeat\n\n')}catch{clients.delete(res)}},15000).unref();
setInterval(()=>{if(getSetting('mode')==='demo'&&getSetting('connected')==='true')setSetting('inventoryAt',new Date().toISOString())},15000).unref();
server.listen(port,host,()=>console.log(`StockDisplay running at http://${host}:${port}/admin and /display`));
