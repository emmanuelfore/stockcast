export function eligible(p, now, inventoryAt, maxAgeSeconds=120, threshold=5){
  if(!p.enabled || !p.image || p.stock<=0 || p.stock<threshold) return false;
  return now-new Date(inventoryAt).getTime()<=maxAgeSeconds*1000;
}
export function rotation(products,count=6,now=Date.now()){
  const pool=[...products], chosen=[];
  while(pool.length && chosen.length<count){
    const weights=pool.map(p=>Math.max(1,10+(p.priority||0)+(p.featured?40:0)+(p.is_new?30:0)+
      (p.restocked_at && now-new Date(p.restocked_at).getTime()<86400000?25:0)+
      (p.stock>=50?20:0)+(p.stock<=10?-20:0)+
      (p.last_shown_at && now-new Date(p.last_shown_at).getTime()<60000?-40:0)+
      (!p.last_shown_at || now-new Date(p.last_shown_at).getTime()>3600000?30:0)-Math.min(30,p.exposure_count||0)));
    const total=weights.reduce((a,b)=>a+b,0); let draw=Math.random()*total; let index=0;
    for(;index<pool.length-1;index++){draw-=weights[index];if(draw<0)break;}
    chosen.push(pool.splice(index,1)[0]);
  }
  return chosen;
}
