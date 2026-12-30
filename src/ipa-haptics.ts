import {Capacitor,registerPlugin} from '@capacitor/core';

const haptics=registerPlugin<{impact(options:{style:'LIGHT'}):Promise<void>}>('Haptics');
const local=registerPlugin<{tap():Promise<void>}>('LexoraHaptics');

// A missing plugin, disabled vibration or unsupported browser never blocks editing.
export function ipaHaptic(){
 if(Capacitor.isNativePlatform()){
  const fallback=()=>{if(Capacitor.isPluginAvailable('LexoraHaptics'))void local.tap().catch(()=>{})};
  if(Capacitor.isPluginAvailable('Haptics'))void haptics.impact({style:'LIGHT'}).catch(fallback);
  else fallback();
 }else{
  try{navigator.vibrate?.(8)}catch{/* optional browser capability */}
 }
}
