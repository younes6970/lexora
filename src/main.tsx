import React from 'react';
import {createRoot} from 'react-dom/client';
import {Capacitor} from '@capacitor/core';
import App from './App.tsx';
import {version} from '../package.json';
import {ensureLaunchProfile} from './storage.ts';
import './style.css';
// Optional local marker: storage failure must never block personal study.
void ensureLaunchProfile(version).catch(()=>console.warn('Local launch profile unavailable.'));
createRoot(document.getElementById('root')!).render(<App/>);
if(import.meta.env.PROD&&!Capacitor.isNativePlatform()&&'serviceWorker' in navigator){
 window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
}
