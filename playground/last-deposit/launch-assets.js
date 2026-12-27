import {districtMaps} from './platform.js';

// Start the common downloads with the renderer module. Select the two large
// district textures only once we know this GPU's texture limit.
const surface=['windows','shops','concrete_pavement_diff','asphalt_02_diff','asphalt_02_nor_gl','asphalt_02_ard','paver-normal','trees','sky','sky-dawn','sky-day','sky-rain'];
const landscape=['parkland','leafy_grass','grass_path_2','leaf-normal','coex-hotel','electronic'];
const geography=['terrain','ridges','skyline'];
const portraits=['twill','bomber','faces','hair','profiles'];
const cast=['joon','mina','tae','patrol','elder','student'];
const inside=['fixtures','materials'];

async function read(path,kind){
  for(let attempt=0;attempt<2;attempt++){
    const url=new URL(path,import.meta.url);
    if(attempt)url.searchParams.set('retry','1');
    try{
      if(kind==='image'){
        const image=new Image();
        image.src=url.href;
        await image.decode();
        return image;
      }
      const response=await fetch(url);
      if(!response.ok)throw new Error('HTTP '+response.status);
      return await response[kind]();
    }catch(error){
      if(attempt){
        if(path==='./art/sky-rain.webp')return null;
        throw new Error('Could not load '+path,{cause:error});
      }
      await new Promise(resolve=>setTimeout(resolve,240));
    }
  }
}

export function prepareAssets(report){
  const total=surface.length+landscape.length+2+geography.length+portraits.length+cast.length+inside.length;
  let done=0;
  report(0,total);
  function start(path,kind='image'){
    const pending=read(path,kind).then(data=>{report(++done,total);return data});
    // Consumers are still being imported. The original promise propagates
    // failures to the launch screen once its consumer is ready.
    pending.catch(()=>{});
    return pending;
  }
  const art=name=>start('./art/'+name+'.webp'+(/^(irradiance|verges)/.test(name)?'?v=14':''));
  const maps=geography.map(name=>start('./'+name+'.json','json'));
  const bodies=cast.map(name=>[name,start('./actors/'+name+'.glb?v=2','arrayBuffer')]);
  const streets=surface.map(art),blocks=landscape.map(art);
  const cloth=Object.fromEntries(portraits.map(name=>[name,start('./actors/'+name+'.webp')]));
  const rooms=inside.map(name=>start('./interiors/'+name+'.webp'));
  let district;
  return {bodies,cloth,rooms,city:maxTextureSize=>
    district??=Promise.all([...streets,...districtMaps(maxTextureSize).map(art),...blocks,...maps])};
}
