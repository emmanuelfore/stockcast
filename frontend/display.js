const app=document.querySelector('#app');
let current=null,slide=0,timer=null,lastIds='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(c,currency)=>new Intl.NumberFormat(undefined,{style:'currency',currency}).format(c/100);
function head(s,dark=false){return `<header class="head"><img class="head-logo" src="/brand/${dark?'cmd-logo-dark.png':'cmd-logo-light.png'}" alt="${esc(s.storeName)}"><span>WHOLESALE COLLECTION</span></header>`}
function foot(s,section){return `<footer class="foot"><span>${esc(section)}</span><span>${esc(s.storeName)} · +263 78 320 2128 · +27 732 092 479</span></footer>`}
function fallback(s){app.innerHTML=`<div class="screen fallback-screen"><main class="fallback fade"><div><img src="/brand/cmd-logo-light.png" alt="${esc(s.storeName)}" class="fallback-logo"><p>Discover more styles in store.</p><div class="fallback-bar">Follow Us On · +263 78 320 2128 · +263 77 841 4493 · +27 732 092 479 · +27 745 224 339</div></div></main></div>`}
function tile(p,s){return `<article class="tile fade"><img src="${esc(p.image)}" alt="${esc(p.name)}"><div class="txt"><h2>${esc(p.name)}</h2><div class="price">${money(p.price_cents,s.currency)}</div><div class="small">${esc(p.sku)} · ${esc(p.sizes.join(' / '))}</div></div></article>`}
function grid(items,s,title,section){let cols=items.length<=2?items.length:items.length<=4?2:3;app.innerHTML=`<div class="screen">${head(s)}<div class="label" style="margin-top:2.5vh">${esc(section)}</div><h1 class="title">${esc(title)}</h1><main class="grid" style="--cols:${cols}">${items.map(p=>tile(p,s)).join('')}</main>${foot(s,section)}</div>`}
function spotlight(p,s,newArrival=false){app.innerHTML=`<div class="screen dark">${head(s,true)}<main class="spot fade"><img src="${esc(p.image)}" alt="${esc(p.name)}"><div class="copy"><div class="label">${newArrival?'NEW ARRIVAL':'IN THE SPOTLIGHT'}</div><h1>${esc(p.name)}</h1><div class="price">${money(p.price_cents,s.currency)}</div><div class="meta">${esc(p.sku)}<br>${esc(p.sizes.join(' · '))}</div></div></main>${foot(s,newArrival?'Just in':'Featured style')}</div>`}
function render(){if(!current)return;const {settings:s,products:p,fresh}=current;if(!fresh||!p.length){fallback(s);return}let mode=s.template;if(mode==='auto')mode=['grid','spotlight','grid','collection','new'][slide%5];if(mode==='new'){const x=p.find(x=>x.is_new||x.restocked_at);if(x)spotlight(x,s,true);else grid(p.slice(0,6),s,'Fresh on the floor','New & notable')}
  else if(mode==='spotlight')spotlight(p.find(x=>x.featured)||p[0],s);
  else if(mode==='collection'){const c=p[0].category;let items=p.filter(x=>x.category===c);if(items.length<3)items=p.slice(0,Math.min(6,p.length));grid(items.slice(0,6),s,c,'THE EDIT')}
  else grid(p.slice(0,6),s,'Available now','THE CURRENT LINEUP');
  for(const x of p.slice(0,6)){const img=new Image();img.src=x.image}
}
async function refresh(){try{const r=await fetch('/api/manifest',{cache:'no-store'});if(!r.ok)throw Error('Unavailable');const next=await r.json();const ids=next.products.map(x=>`${x.id}:${x.stock}:${x.price_cents}:${x.image}`).join('|');const changed=ids!==lastIds||next.fresh!==current?.fresh||next.settings.template!==current?.settings.template||next.settings.storeName!==current?.settings.storeName||next.settings.currency!==current?.settings.currency;current=next;lastIds=ids;if(changed)render()}catch{if(current){current.fresh=false;render()}else fallback({storeName:'CMD Fashion Wholesale'})}}
function rotate(){slide++;render();timer=setTimeout(rotate,slide%5===1?8000:12000)}
const stream=new EventSource('/api/events');stream.addEventListener('refresh',refresh);stream.onerror=()=>{};
refresh();timer=setTimeout(rotate,12000);setInterval(refresh,5000);
