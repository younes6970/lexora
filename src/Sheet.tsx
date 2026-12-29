import {useEffect,useRef,type PointerEvent,type ReactNode,type RefObject} from 'react';

// Keep the action area above the on-screen keyboard, including WebViews
// where the layout viewport does not resize with the visual viewport.
export function useLayerViewport<T extends HTMLElement>(ref:RefObject<T|null>){
 useEffect(()=>{
  const viewport=window.visualViewport;
  const sync=()=>{
   const el=ref.current;if(!el)return;
   el.style.setProperty('--layer-height',viewport?viewport.height+'px':'100dvh');
   el.style.setProperty('--layer-bottom',viewport?Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop)+'px':'0px');
  };
  sync();viewport?.addEventListener('resize',sync);viewport?.addEventListener('scroll',sync);window.addEventListener('resize',sync);
  return()=>{viewport?.removeEventListener('resize',sync);viewport?.removeEventListener('scroll',sync);window.removeEventListener('resize',sync)};
 },[ref]);
}

export function Sheet({children,footer,onClose,title,busy=false}:{children:ReactNode;footer?:ReactNode;onClose:()=>void;title:string;busy?:boolean}){
 const ref=useRef<HTMLDialogElement>(null),heading=useRef<HTMLHeadingElement>(null);
 const entrance=useRef<Animation|null>(null);
 const drag=useRef<{id:number;y:number;x:number}|null>(null),outside=useRef(false);
 useLayerViewport(ref);
 useEffect(()=>{
  const d=ref.current,previous=document.activeElement;
  if(d&&!d.open)d.showModal();
  heading.current?.focus({preventScroll:true});
  if(d&&!matchMedia('(prefers-reduced-motion: reduce)').matches)entrance.current=d.animate([{transform:'translateY(100%)'},{transform:'translateY(0)'}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});
  return()=>{entrance.current?.cancel();if(d?.open)d.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})};
 },[]);
 const reset=()=>{drag.current=null;ref.current?.classList.remove('dragging');ref.current?.style.removeProperty('--drag-y')};
 const begin=(e:PointerEvent<HTMLDivElement>)=>{
  if(busy||outside.current||!e.isPrimary||e.button!==0)return;
  entrance.current?.cancel();
  drag.current={id:e.pointerId,x:e.clientX,y:e.clientY};
  e.currentTarget.setPointerCapture(e.pointerId);
  ref.current?.classList.add('dragging');
 };
 const move=(e:PointerEvent<HTMLDivElement>)=>{
  const start=drag.current;if(!start||start.id!==e.pointerId)return;
  ref.current?.style.setProperty('--drag-y',Math.max(0,e.clientY-start.y)+'px');
 };
 const end=(e:PointerEvent<HTMLDivElement>)=>{
  const start=drag.current;
  if(!start||start.id!==e.pointerId)return;
  const dy=e.clientY-start.y,dx=e.clientX-start.x;
  reset();
  if(!busy&&dy>=70&&dy>Math.abs(dx))onClose();
 };
 const isOutside=(e:PointerEvent<HTMLDialogElement>)=>{
  // Touch hit-testing may retarget a backdrop tap near a rounded edge to the header.
  const r=e.currentTarget.getBoundingClientRect();
  return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
 };
 return <dialog ref={ref} className="bottom-sheet" aria-label={title}
  onCancel={e=>{e.preventDefault();if(!busy)onClose()}}
  onPointerDownCapture={e=>{outside.current=isOutside(e)}}
  onPointerUp={e=>{outside.current=outside.current&&isOutside(e)}}
  onClickCapture={e=>{const dismiss=outside.current;outside.current=false;if(dismiss){e.preventDefault();e.stopPropagation();if(!busy)onClose()}}}
  onPointerCancel={()=>{outside.current=false}}>
  <div className="sheet">
   <div className="sheet-head" onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={reset} onLostPointerCapture={reset}>
    <div className="handle" aria-hidden="true"/><h2 ref={heading} tabIndex={-1}>{title}</h2>
   </div>
   <div className="sheet-body">{children}</div>
   {footer&&<div className="sheet-footer">{footer}</div>}
  </div>
 </dialog>
}
