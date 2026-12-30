import type {CapacitorConfig} from '@capacitor/cli';
const config:CapacitorConfig={appId:'ir.lexora.app',appName:'Lexeno',plugins:{LocalNotifications:{presentationOptions:['banner','list','sound']}},webDir:'dist',server:{hostname:'localhost',androidScheme:'https',iosScheme:'capacitor'}};
export default config;
