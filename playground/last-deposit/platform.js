// iPadOS can report the desktop Safari user agent. A phone-sized desktop
// window or a touch-enabled laptop with a mouse should keep its controls.
export function detectMobile(device,media){
  const ua=device.userAgent||'';
  if(device.userAgentData?.mobile||/Android|iPhone|iPod|iPad|Mobile|IEMobile/i.test(ua))return true;
  if(device.maxTouchPoints>1&&device.platform==='MacIntel')return true;
  return device.maxTouchPoints>0&&media('(pointer: coarse)').matches&&media('(hover: none)').matches;
}
export const isMobile=typeof window!=='undefined'&&detectMobile(navigator,q=>window.matchMedia(q));
export function usesTouch(pref='auto',mobile=isMobile){
  return pref==='touch'||(pref!=='keyboard'&&mobile);
}

// Load one matched pair for this device. Changing input methods should not
// download a second set or replace the textures during a drive.
export function districtMaps(maxTextureSize,mobile=isMobile){
  return mobile||maxTextureSize<3240?['irradiance-mobile','verges-mobile']:['irradiance','verges'];
}
