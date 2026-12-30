import React from 'react';
import {createRoot} from 'react-dom/client';
import {Capacitor} from '@capacitor/core';
import App from './App.tsx';
import {version} from '../package.json';
import {ensureLaunchProfile} from './storage.ts';
import {applyTheme,getSavedTheme} from './theme.ts';
import {t,uiLocale} from './i18n.ts';
// Include the shared palette in Vite’s module graph before mounting the app.
import './theme.css';
import './fonts.css';
import './controls.css';
import './style.css';
import './hero.css';
document.documentElement.lang=uiLocale.language;
document.documentElement.dir=uiLocale.direction;
document.title=t('app.title');
applyTheme(getSavedTheme());
// Optional local marker: storage failure must never block personal study.
void ensureLaunchProfile(version).catch(()=>console.warn('Local launch profile unavailable.'));
createRoot(document.getElementById('root')!).render(<App/>);
if(import.meta.env.PROD&&!Capacitor.isNativePlatform()&&'serviceWorker' in navigator){
 window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
}
