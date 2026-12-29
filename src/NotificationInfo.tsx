import {t} from './i18n.ts';
import {Sheet} from './Sheet.tsx';
import {Capacitor} from '@capacitor/core';

export type NotificationKind='reviewAlerts'|'reminderEnabled';

export const notificationTitles={
 reviewAlerts:t('settings.reviewAlerts'),
 reminderEnabled:t('settings.dailyReminder'),
};

export function NotificationInfo({kind,onClose}:{kind:NotificationKind;onClose:()=>void}){
 const review=kind==='reviewAlerts',native=Capacitor.isNativePlatform();
 return <Sheet title={notificationTitles[kind]} onClose={onClose}>
  <article className="method-guide">
   <p className="method-guide-intro">{review?t('settings.alertInfo.reviewIntro'):t('settings.alertInfo.dailyIntro')}</p>
   <section><h3>{t('settings.methodInfo.how')}</h3><p>{review?t('settings.alertInfo.reviewHow'):t('settings.alertInfo.dailyHow')}</p></section>
   <section className="method-guide-example"><h3>{t('settings.methodInfo.example')}</h3><p>{review?t('settings.alertInfo.reviewExample'):t('settings.alertInfo.dailyExample')}</p></section>
   <section><h3>{t('settings.alertInfo.permissionTitle')}</h3><p>{native?t('settings.alertInfo.nativePermission'):t('settings.webPushHint')}</p></section>
   <section className="method-guide-note"><h3>{t('settings.alertInfo.offTitle')}</h3><p>{t('settings.alertInfo.offNote')}</p></section>
  </article>
 </Sheet>;
}
