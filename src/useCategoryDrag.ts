import {useLayoutEffect,useRef,useState,type KeyboardEvent,type PointerEvent} from 'react';
import type {Category} from './categories.ts';

type Drag={
 from:number; to:number; pointer:number|null; start:number; y:number;
 rows:HTMLElement[]; tops:number[]; heights:number[]; gap:number;
 body:HTMLElement; scroll:number; frame:number; dropping:boolean; offset:number;
};

export function useCategoryDrag(categories:readonly Category[],move:(id:string,index:number)=>Promise<boolean>){
 const current=useRef<Drag|null>(null);
 const [position,setPosition]=useState<number|null>(null);

 function clear(){
  const d=current.current;
  if(!d)return;
  cancelAnimationFrame(d.frame);
  d.body.classList.remove('sorting');
  for(const row of d.rows){
   row.classList.remove('lifted');
   row.style.removeProperty('transform');
  }
  current.current=null;
  setPosition(null);
 }
 function cancel(){
  if(!current.current||current.current.dropping)return false;
  clear();
  return true;
 }
 useLayoutEffect(()=>{
  window.addEventListener('blur',cancel);
  window.addEventListener('resize',cancel);
  return ()=>{
   window.removeEventListener('blur',cancel);
   window.removeEventListener('resize',cancel);
   clear();
  };
 },[categories]);

 function begin(button:HTMLButtonElement,from:number,pointer:number|null,y:number){
  const list=button.closest<HTMLElement>('.category-list')!;
  const body=list.parentElement!;
  const rows=Array.from(list.querySelectorAll<HTMLElement>('.category-row'));
  const rects=rows.map(row=>row.getBoundingClientRect());
  const d:Drag={from,to:from,pointer,start:y,y,rows,body,scroll:body.scrollTop,frame:0,dropping:false,offset:0,
   tops:rects.map(r=>r.top),heights:rects.map(r=>r.height),gap:parseFloat(getComputedStyle(list).rowGap)};
  current.current=d;
  for(const animation of rows[from]!.getAnimations())animation.cancel();
  body.classList.add('sorting');
  rows[from]!.classList.add('lifted');
  setPosition(from);
  return d;
 }
 function snap(d:Drag,to:number){
  return d.tops[to]!-d.tops[d.from]!+(to>d.from?d.heights[to]!-d.heights[d.from]!:0);
 }
 function render(d:Drag,to:number,offset:number){
  d.offset=offset;
  if(to!==d.to){
   const step=d.heights[d.from]!+d.gap;
   d.rows.forEach((row,i)=>{
    if(i===d.from)return;
    const shift=i>d.from&&i<=to?-step:i<d.from&&i>=to?step:0;
    row.style.transform=shift?'translateY('+shift+'px)':'';
   });
   d.to=to;
   setPosition(to);
  }
  d.rows[d.from]!.style.transform='translate3d(0,'+offset+'px,0)';
 }
 function track(d:Drag){
  const offset=Math.max(snap(d,0),Math.min(snap(d,d.rows.length-1),d.y-d.start+d.body.scrollTop-d.scroll));
  // Compare the moving edge with the original midpoints, even for wrapped names.
  let to=d.from;
  const top=d.tops[d.from]!+offset;
  while(to>0&&top<d.tops[to-1]!+d.heights[to-1]!/2)to--;
  while(offset>0&&to<d.rows.length-1&&top+d.heights[d.from]!>d.tops[to+1]!+d.heights[to+1]!/2)to++;
  render(d,to,offset);
 }
 function tick(d:Drag,time:number){
  d.frame=0;
  const bounds=d.body.getBoundingClientRect();
  const edge=Math.min(56,bounds.height/4);
  const speed=Math.max(-1,Math.min(1,(Math.max(0,d.y-bounds.bottom+edge)-Math.max(0,bounds.top+edge-d.y))/edge));
  const before=d.body.scrollTop;
  const now=performance.now();
  if(speed&&Math.abs(d.y-d.start)>=4)d.body.scrollTop+=speed*Math.min(32,Math.max(4,now-time))*.7;
  track(d);
  if(d.body.scrollTop!==before)d.frame=requestAnimationFrame(()=>tick(d,now));
 }
 async function drop(d:Drag){
  cancelAnimationFrame(d.frame);
  const target=snap(d,d.to);
  const row=d.rows[d.from]!;
  // Animate the residual distance independently of the saved DOM order.
  if(d.offset!==target&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   row.animate([{translate:'0 '+(d.offset-target)+'px'},{translate:'0 0'}],{duration:160,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
  if(d.from===d.to){clear();return}
  d.dropping=true;
  render(d,d.to,target);
  // Keep the preview in place until the saved order is rendered.
  if(!await move(categories[d.from]!.id,d.to)&&current.current===d)clear();
 }
 function handle(index:number){
  return {
   'aria-pressed':current.current?.from===index,
   onPointerDown(e:PointerEvent<HTMLButtonElement>){
    if(!e.isPrimary||e.button!==0||current.current)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    begin(e.currentTarget,index,e.pointerId,e.clientY);
   },
   onPointerMove(e:PointerEvent<HTMLButtonElement>){
    const d=current.current;
    if(d?.pointer!==e.pointerId||d.dropping)return;
    d.y=e.clientY;
    if(!d.frame){
     const time=performance.now();
     d.frame=requestAnimationFrame(()=>tick(d,time));
    }
   },
   onPointerUp(e:PointerEvent<HTMLButtonElement>){
    const d=current.current;
    if(d?.pointer!==e.pointerId||d.dropping)return;
    d.y=e.clientY;
    track(d);
    void drop(d);
   },
   onLostPointerCapture(e:PointerEvent<HTMLButtonElement>){
    if(current.current?.pointer===e.pointerId)cancel();
   },
   onPointerCancel(e:PointerEvent<HTMLButtonElement>){
    if(current.current?.pointer===e.pointerId)cancel();
   },
   onBlur(){if(current.current?.pointer===null)cancel()},
   onKeyDown(e:KeyboardEvent<HTMLButtonElement>){
    const d=current.current;
    if(d&&(d.pointer!==null||d.dropping))return;
    if(e.key===' '||e.key==='Enter'){
     e.preventDefault();
     if(!e.repeat){if(d)void drop(d);else begin(e.currentTarget,index,null,0)}
    }else if(d&&(e.key==='ArrowUp'||e.key==='ArrowDown')){
     e.preventDefault();
     const to=Math.max(0,Math.min(d.rows.length-1,d.to+(e.key==='ArrowUp'?-1:1)));
     render(d,to,snap(d,to));
     d.rows[index]!.scrollIntoView({block:'nearest'});
    }
   }
  };
 }
 return {handle,cancel,position};
}
