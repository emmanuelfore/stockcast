import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const kinds = [
  ['Linen Shirt','Shirts','#c9b99d'],['Oxford Shirt','Shirts','#899db1'],['Relaxed Tee','T-Shirts','#d3a68a'],
  ['Cargo Pants','Pants','#6f7664'],['Wide Leg Pants','Pants','#b09c89'],['Denim Jacket','Jackets','#6581a0'],
  ['Canvas Jacket','Jackets','#9e8772'],['Ribbed Dress','Dresses','#b67f83'],['Wrap Dress','Dresses','#819e91'],
  ['Knit Sweater','Knitwear','#b7a399'],['Zip Hoodie','Knitwear','#8b909c'],['Pleated Skirt','Skirts','#a88c94']
];
const colors = ['Sand','Slate','Olive','Cream','Black'];
const sizes = ['S','M','L','XL'];
const esc = s => String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));

export function openStore(dataDir) {
  mkdirSync(dataDir,{recursive:true});
  const imageDir=join(dataDir,'images'); mkdirSync(imageDir,{recursive:true});
  const db=new DatabaseSync(join(dataDir,'stockdisplay.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS products(
      id INTEGER PRIMARY KEY, source TEXT NOT NULL DEFAULT 'demo', external_id TEXT NOT NULL,
      name TEXT NOT NULL, sku TEXT NOT NULL, category TEXT NOT NULL, color TEXT, sizes TEXT,
      price_cents INTEGER NOT NULL CHECK(price_cents>=0), stock INTEGER NOT NULL CHECK(stock>=0),
      image TEXT, featured INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 0, is_new INTEGER NOT NULL DEFAULT 0,
      restocked_at TEXT, updated_at TEXT NOT NULL, last_shown_at TEXT,
      exposure_count INTEGER NOT NULL DEFAULT 0, UNIQUE(source,external_id));
    CREATE INDEX IF NOT EXISTS products_source_stock ON products(source,stock);
    CREATE INDEX IF NOT EXISTS products_category ON products(category);
    CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,at TEXT NOT NULL,type TEXT NOT NULL,product_id INTEGER,detail TEXT);
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,salt TEXT NOT NULL);
  `);
  const getSetting=key=>db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value;
  const setSetting=(key,value)=>db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,String(value));
  if(!getSetting('mode')) setSetting('mode','demo');
  if(!getSetting('storeName')||getSetting('storeName')==='STOCK / DISPLAY') setSetting('storeName','CMD Fashion Wholesale');
  if(!getSetting('currency')) setSetting('currency','USD');
  if(!getSetting('threshold')) setSetting('threshold','5');
  if(!getSetting('maxAgeSeconds')) setSetting('maxAgeSeconds','120');
  if(!getSetting('template')) setSetting('template','auto');
  if(!getSetting('connected')) setSetting('connected','true');
  if(!getSetting('inventoryAt')) setSetting('inventoryAt',new Date().toISOString());
  if(db.prepare("SELECT COUNT(*) n FROM products WHERE source='demo'").get().n===0) seed();

  function seed(){
    const insert=db.prepare(`INSERT INTO products(source,external_id,name,sku,category,color,sizes,price_cents,stock,image,featured,priority,is_new,updated_at)
      VALUES('demo',?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for(let i=0;i<60;i++){
      const [kind,category,tone]=kinds[i%kinds.length];
      const color=colors[Math.floor(i/kinds.length)]; const sku=`SD-${String(i+1).padStart(4,'0')}`;
      const image=`/images/${sku}.svg`; const filename=join(imageDir,`${sku}.svg`);
      if(!existsSync(filename)) writeFileSync(filename,art(kind,color,tone,i));
      insert.run(sku,`${color} ${kind}`,sku,category,color,JSON.stringify(sizes.slice(i%3)),
        1800+(i%12)*375,i%13===0?0:i%11===0?3:7+(i*7)%83,image,i%9===0?1:0,i%9===0?30:0,i>51?1:0,new Date().toISOString());
    }
    db.prepare('INSERT INTO events(at,type,detail) VALUES(?,?,?)').run(new Date().toISOString(),'demo_seed','60 fictional products');
  }
  function art(kind,color,tone,i){
    const garment = /Pants/.test(kind)?'<path d="M285 125h230l-24 500h-83l-32-285-34 285h-83z"/>':
      /Skirt/.test(kind)?'<path d="M325 125h150l70 475H255z"/>':
      /Dress/.test(kind)?'<path d="M327 118h146l61 482H266z"/>':
      '<path d="M326 118h148l82 75-38 85-45-25v350H327V253l-45 25-38-85z"/>';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#eee9e1"/><stop offset="1" stop-color="#d8d1c7"/></linearGradient><filter id="s"><feGaussianBlur stdDeviation="16"/></filter></defs><rect width="800" height="800" fill="url(#g)"/><circle cx="650" cy="140" r="160" fill="#ffffff" opacity=".26"/><ellipse cx="400" cy="675" rx="190" ry="28" fill="#6f625c" opacity=".15" filter="url(#s)"/><g fill="${tone}" stroke="#655d59" stroke-opacity=".25" stroke-width="3">${garment}</g><path d="M370 121q30 48 60 0" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="5"/><text x="40" y="740" font-family="Arial,sans-serif" font-size="24" letter-spacing="5" fill="#625c59">${esc(color.toUpperCase())} / ${String(i+1).padStart(2,'0')}</text></svg>`;
  }
  return {db,imageDir,getSetting,setSetting,seed};
}
