import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight} from 'lucide-react';
import {useLang,useText} from './ui';

export function FeaturedCarousel({items,BookCard}){
  const lang=useLang(),t=useText(),track=useRef(null),[pages,setPages]=useState(1),[page,setPage]=useState(0);
  const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  useEffect(()=>{
    const node=track.current;if(!node)return;
    const measure=()=>{
      const card=node.firstElementChild,gap=parseFloat(window.getComputedStyle(node).columnGap)||0;
      const perPage=card?Math.max(1,Math.floor((node.clientWidth+gap)/(card.getBoundingClientRect().width+gap))):1;
      const count=Math.max(1,Math.ceil(items.length/perPage));setPages(count);
      const max=node.scrollWidth-node.clientWidth;setPage(max>1?Math.min(count-1,Math.round(Math.abs(node.scrollLeft)/max*(count-1))):0);
    };
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;
    if(observer)observer.observe(node);else window.addEventListener('resize',measure);
    measure();return()=>{observer?.disconnect();window.removeEventListener('resize',measure);};
  },[items.length,lang]);
  function go(value){
    const node=track.current;if(!node)return;const next=Math.max(0,Math.min(pages-1,value)),max=node.scrollWidth-node.clientWidth;
    node.scrollTo({left:(lang==='ur'?-1:1)*(pages>1?next/(pages-1)*max:0),behavior:reduced()?'auto':'smooth'});setPage(next);
  }
  const Previous=lang==='ur'?ArrowRight:ArrowLeft,Next=lang==='ur'?ArrowLeft:ArrowRight;
  const description=t('carousel','کتابوں کا سلائیڈر');
  return <div className="featured-carousel-frame">
    <div className="featured-carousel" ref={track} role="region" aria-roledescription={description} aria-label={t('Featured books carousel','نمایاں کتابوں کا مجموعہ')} tabIndex={0} onScroll={()=>{const node=track.current,max=node.scrollWidth-node.clientWidth;if(max>1)setPage(Math.min(pages-1,Math.round(Math.abs(node.scrollLeft)/max*(pages-1))));}} onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();go(page+(event.key===(lang==='ur'?'ArrowLeft':'ArrowRight')?1:-1));}}}>
      {items.map((item,index)=><BookCard key={item.id} item={item} index={index}/>)}
    </div>
    <div className="carousel-navigation"><button className="icon-button carousel-previous" type="button" disabled={page===0} onClick={()=>go(page-1)} aria-label={t('Previous books','پچھلی کتابیں')}><Previous size={22}/></button><div className="carousel-indicators" aria-label={t('Choose a bookshelf page','کتابوں کا صفحہ منتخب کریں')}>{Array.from({length:pages},(_,index)=><button type="button" key={index} className={page===index?'active':''} aria-current={page===index?'true':undefined} aria-label={t(`Book carousel page ${index+1}`,`کتابوں کا صفحہ ${index+1}`)} onClick={()=>go(index)}><span aria-hidden="true"/></button>)}</div><button className="icon-button carousel-next" type="button" disabled={page===pages-1} onClick={()=>go(page+1)} aria-label={t('Next books','اگلی کتابیں')}><Next size={22}/></button></div>
  </div>;
}
