import test from 'node:test';
import assert from 'node:assert/strict';
import {dimensions} from '../collision.js';
import {fleetBody,fleetNose,coachwork} from '../vehicles/fleet.js';

function nose(type,style){
  const sport=type==='hero'||type==='tuner',van=type==='van';
  const spec=fleetBody({...dimensions(type),type,van,sport,sill:van?.216:sport?.135:.169},style);
  return fleetNose(spec);
}

test('projectors stay in the moulded lens and within the measurable beam range for every style',()=>{
  for(const type of ['hero','police','taxi','sedan','van','tuner']){
    for(const style of ['',...coachwork[type]||[]]){
      const {bulbs,corners,path,base,top,g}=nose(type,style);
      assert.ok(bulbs.length>=2); // The centre of projector 1 drives the dipped beam.
      assert.ok(base<top&&g<dimensions(type).W);
      assert.ok(bulbs[1][0]>.5&&bulbs[1][0]<.7&&bulbs[1][1]>.57&&bulbs[1][1]<.79);
      for(const [x,y] of bulbs){
        corners.forEach(([u,v],i)=>{
          const [a,b]=corners[(i+1)%corners.length];
          assert.ok((x-u)*(b-v)-(y-v)*(a-u)<0,type+' '+style);
        });
      }
      for(let i=1;i<path.length;i++)assert.notDeepEqual(path[i],path[i-1]);
    }
  }
});

test('the wagon, crossover, liftback and city saloon keep distinct signatures in the traffic queue',()=>{
  const signatures=['',...coachwork.sedan].map(style=>nose('sedan',style));
  assert.equal(new Set(signatures.map(n=>JSON.stringify(n.path))).size,signatures.length);
  assert.equal(new Set(signatures.map(n=>n.g)).size,signatures.length);
  assert.notDeepEqual(nose('taxi','cab').path,nose('taxi','').path);
});
