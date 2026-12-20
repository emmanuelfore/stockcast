import test from 'node:test';
import assert from 'node:assert/strict';
import {eligible,rotation} from '../backend/engine.mjs';

const now=Date.now(),at=new Date(now).toISOString();
const base={enabled:1,image:'/images/x.svg',stock:10};
test('stock and image eligibility',()=>{
  assert.equal(eligible(base,now,at,120,5),true);
  assert.equal(eligible({...base,stock:0},now,at,120,5),false);
  assert.equal(eligible({...base,stock:4},now,at,120,5),false);
  assert.equal(eligible({...base,image:null},now,at,120,5),false);
  assert.equal(eligible({...base,enabled:0},now,at,120,5),false);
});
test('stale inventory is excluded',()=>assert.equal(eligible(base,now,new Date(now-121000).toISOString(),120,5),false));
test('rotation selects without duplicates',()=>{
  const selected=rotation(Array.from({length:12},(_,i)=>({...base,id:i})),6,now);
  assert.equal(selected.length,6);assert.equal(new Set(selected.map(p=>p.id)).size,6);
});
