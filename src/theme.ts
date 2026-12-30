import {Capacitor,registerPlugin} from '@capacitor/core';

export type Theme='light'|'dark';
export const THEME_KEY='lexeno.theme.v1';
export function normalizeTheme(value:unknown):Theme{return value==='dark'?'dark':'light'}
let saved:Theme='light';
try{saved=normalizeTheme(localStorage.getItem(THEME_KEY))}catch{/* Storage may be unavailable; study remains usable. */}

const appearance=registerPlugin<{apply(options:{theme:Theme;background:string}):Promise<void>}>('LexenoAppearance');
export function getSavedTheme():Theme{return saved}
export function applyTheme(theme:Theme){
 const root=document.documentElement;
 root.dataset.theme=theme;
 const background=getComputedStyle(root).getPropertyValue('--color-background').trim();
 if(background){
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',background);
  if(Capacitor.isNativePlatform()&&Capacitor.isPluginAvailable('LexenoAppearance')){
   void appearance.apply({theme,background}).catch(()=>{/* Web theme is still applied. */});
  }
 }
}
export function saveTheme(theme:Theme){
 saved=theme;
 try{localStorage.setItem(THEME_KEY,theme)}catch{/* Keep the chosen appearance for this session. */}
 applyTheme(theme);
}
