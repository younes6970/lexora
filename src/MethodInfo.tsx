import {t} from './i18n.ts';
import {Sheet} from './Sheet.tsx';
import type {SchedulerId} from './lexora-learning-engine.ts';

export const methods = [
 {id:'fsrs:7',title:t('settings.fsrs.title'),hint:t('settings.fsrs.hint')},
 {id:'sm2:1',title:t('settings.sm2.title'),hint:t('settings.sm2.hint')},
 {id:'leitner:1',title:t('settings.leitner.title'),hint:t('settings.leitner.hint')},
] as const;

const guides={
 'fsrs:7':{
  overview:t('settings.methodInfo.fsrs.overview'),
  mechanism:t('settings.methodInfo.fsrs.mechanism'),
  example:t('settings.methodInfo.fsrs.example'),
  fit:t('settings.methodInfo.fsrs.fit'),
 },
 'sm2:1':{
  overview:t('settings.methodInfo.sm2.overview'),
  mechanism:t('settings.methodInfo.sm2.mechanism'),
  example:t('settings.methodInfo.sm2.example'),
  fit:t('settings.methodInfo.sm2.fit'),
 },
 'leitner:1':{
  overview:t('settings.methodInfo.leitner.overview'),
  mechanism:t('settings.methodInfo.leitner.mechanism'),
  example:t('settings.methodInfo.leitner.example'),
  fit:t('settings.methodInfo.leitner.fit'),
 },
} satisfies Record<SchedulerId,Record<'overview'|'mechanism'|'example'|'fit',string>>;

export function MethodInfo({method,onClose}:{method:SchedulerId;onClose:()=>void}){
 const title=methods.find(item=>item.id===method)!.title;
 const guide=guides[method];
 return <Sheet title={title} onClose={onClose}>
  <article className="method-guide" aria-label={t('settings.methodInfo.open',{method:title})}>
   <p className="method-guide-intro">{guide.overview}</p>
   <section><h3>{t('settings.methodInfo.how')}</h3><p>{guide.mechanism}</p></section>
   <section className="method-guide-example"><h3>{t('settings.methodInfo.example')}</h3><p>{guide.example}</p></section>
   <section><h3>{t('settings.methodInfo.fit')}</h3><p>{guide.fit}</p></section>
   <section><h3>{t('settings.methodInfo.tipTitle')}</h3><p>{t('settings.methodInfo.tip')}</p></section>
   <section className="method-guide-note"><h3>{t('settings.methodInfo.switchTitle')}</h3><p>{t('settings.methodInfo.switchNote')}</p></section>
  </article>
 </Sheet>;
}
