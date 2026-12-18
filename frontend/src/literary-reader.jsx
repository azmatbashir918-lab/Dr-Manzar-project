import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Bookmark,Share2,Maximize2,Minimize2,Settings2,Headphones} from 'lucide-react';
import {api,safeMedia} from './api';
import {LocalLink,Notice} from './ui';
import {Purchase} from './purchase';
import {useAuthor} from './author-context';
import {localizedLabel} from './localization';

import './literary-reader.css';

const defaults={font:'nastaliq',size:24,spacing:1,theme:'paper'};
function load(key){
  try{return JSON.parse(localStorage.getItem('majlis:'+key))}catch{return null}
}
function save(key,value){
  try{localStorage.setItem('majlis:'+key,JSON.stringify(value));return true}catch{return false}
}
function preferences(){
  const p=load('preferences');
  return p && ['nastaliq','naskh'].includes(p.font) && [0,1,2].includes(p.spacing)
    && ['paper','light','night'].includes(p.theme) && p.size>=18 && p.size<=36 && p.size%2===0 ? p : defaults;
}
// Local revision markers only. Do not persist prose, protected URLs or signed parameters.
function marker(value){
  let n=0;
  for(const c of value)n=(Math.imul(n,31)+c.codePointAt(0))|0;
  return n.toString(36);
}

function useNeighbours(id){
  const [pair,setPair]=useState([]);
  useEffect(()=>{
    const controller=new AbortController();
    async function search(){
      let previous,found=false;
      for(let offset=0;!controller.signal.aborted;){
        const {items,total}=await api('/content/articles?language=ur&limit=50&offset='+offset,{signal:controller.signal});
        for(const item of items){
          if(found){setPair([previous,item.slug,found]);return}
          if(item.id===id)found=item.slug;
          else previous=item.slug;
        }
        offset+=items.length;
        if(!items.length||offset>=total){if(found)setPair([previous,null,found]);return}
      }
    }
    search().catch(()=>setPair([]));
    return ()=>controller.abort();
  },[id]);
  return pair;
}

function Player({track,storageKey,onTime}){
  const ref=useRef(null);
  const [open,setOpen]=useState(false);
  const [state,setState]=useState('idle');
  const [speed,setSpeed]=useState(1);
  useEffect(()=>{
    const audio=ref.current;
    if(!audio)return;
    return ()=>{audio.pause();audio.removeAttribute('src');audio.load()};
  },[open]);
  if(!track)return <span>آڈیو دستیاب نہیں ہے</span>;
  if(!open)return <button onClick={()=>setOpen(true)}><Headphones size={17}/>آڈیو سنیں</button>;
  function remember(audio){
    if(Number.isFinite(audio.duration))save(storageKey,audio.ended?0:audio.currentTime);
  }
  function skip(seconds){
    const a=ref.current;
    a.currentTime=Math.max(0,Math.min(a.duration,a.currentTime+seconds));
  }
  return <div className="lr-player">
    <Headphones aria-hidden="true" size={19}/>
    <audio ref={ref} aria-label="مضمون کی آڈیو" controls preload="metadata" dir="ltr" src={track.src}
      onLoadStart={()=>setState('loading')} onError={()=>setState('error')}
      onLoadedMetadata={e=>{
        const a=e.currentTarget,pos=load(storageKey);
        if(pos>0&&pos<a.duration)a.currentTime=pos;
        a.playbackRate=speed;setState('ready');
      }} onTimeUpdate={e=>{remember(e.currentTarget);onTime(e.currentTarget.currentTime)}}
      onEnded={()=>save(storageKey,0)}/>
    {state==='ready'&&<>
      <button aria-label="پندرہ سیکنڈ پیچھے" dir="ltr" onClick={()=>skip(-15)}>−15</button>
      <button aria-label="پندرہ سیکنڈ آگے" dir="ltr" onClick={()=>skip(15)}>+15</button>
      <select aria-label="آڈیو کی رفتار" dir="ltr" value={speed} onChange={e=>{
        const rate=Number(e.target.value);setSpeed(rate);ref.current.playbackRate=rate;
      }}>{[0.75,1,1.25,1.5,2].map(n=><option key={n} value={n}>{n}×</option>)}</select>
    </>}
    {state==='loading'&&<span>آڈیو لوڈ ہو رہی ہے…</span>}
    {state==='error'&&<span role="alert">آڈیو لوڈ نہیں ہو سکی۔</span>}
  </div>;
}

function usePosition(key,body,bar,root){
  const [progress,setProgress]=useState(0);
  useLayoutEffect(()=>{
    let frame,active=true;
    const saved=load(key);
    const top=()=>bar.current.offsetHeight;
    function update(){
      const rect=body.current.getBoundingClientRect();
      const ratio=Math.min(1,Math.max(0,(innerHeight-rect.top)/Math.max(1,rect.height)));
      setProgress(Math.round(100*ratio));
      const y=top();
      const nodes=[...body.current.children];
      const index=nodes.findIndex(el=>el.getBoundingClientRect().bottom>y);
      const anchor=nodes[index]?.getBoundingClientRect();
      save(key,rect.top>y?null:anchor?{index,fraction:(y-anchor.top)/anchor.height}:{index:nodes.length-1,fraction:1});
    }
    function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(update)}
    const el=root.current;
    function start(){
      if(!active)return;
      const node=body.current.children[saved?.index];
      if(node){
        const r=node.getBoundingClientRect();
        window.scrollBy({top:r.top+saved.fraction*r.height-bar.current.offsetHeight,behavior:'instant'});
      }
      schedule();
      window.addEventListener('scroll',schedule);
      window.addEventListener('resize',schedule);
      el.addEventListener('scroll',schedule);
    }
    document.fonts.ready.then(start);
    return ()=>{active=false;cancelAnimationFrame(frame);window.removeEventListener('scroll',schedule);
      window.removeEventListener('resize',schedule);el.removeEventListener('scroll',schedule)};
  },[key]);
  return progress;
}

function Controls({prefs,change}){
  return <div className="lr-options">
    <label>خط<select value={prefs.font} onChange={e=>change({font:e.target.value})}>
      <option value="nastaliq">نستعلیق</option><option value="naskh">نسخ</option>
    </select></label>
    <div dir="ltr"><button disabled={prefs.size<=18} aria-label="حروف چھوٹے کریں" onClick={()=>change({size:prefs.size-2})}>−</button>
      <output>{prefs.size}px</output>
      <button disabled={prefs.size>=36} aria-label="حروف بڑے کریں" onClick={()=>change({size:prefs.size+2})}>+</button></div>
    <label>سطروں کا فاصلہ<select value={prefs.spacing} onChange={e=>change({spacing:Number(e.target.value)})}>
      <option value="0">کم</option><option value="1">معتدل</option><option value="2">زیادہ</option>
    </select></label>
    <label>پس منظر<select aria-label="پس منظر" value={prefs.theme} onChange={e=>change({theme:e.target.value})}>
      <option value="paper">کاغذی</option><option value="light">سفید</option><option value="night">رات</option>
    </select></label>
    <button onClick={()=>change(defaults)}>اصل ترتیب</button>
  </div>;
}
export function LiteraryReader({item,v,account}){
  const author=useAuthor('ur').name;
  const id='ur:'+item.id;
  const [prev,next,publicSlug]=useNeighbours(item.id);
  const [prefs,setPrefs]=useState(preferences);
  const [saved,setSaved]=useState(()=>load(id+':bookmark')===true);
  const [message,setMessage]=useState('');
  const [copy,setCopy]=useState('');
  const [options,setOptions]=useState(false);
  const [focus,setFocus]=useState(false);
  const root=useRef(null),body=useRef(null),bar=useRef(null);
  const text=v.body||'';
  const revision=id+':'+marker(text);
  const progress=usePosition(revision,body,bar,root);
  const paragraphs=text.split(/\r?\n(?:[ \t]*\r?\n)+/);
  const words=text.trim().split(/\s+/).filter(Boolean).length;
  const src=safeMedia(v.audioUrl);
  // Only authorized, explicitly supplied alternates may be added here.
  const tracks=[{kind:'human',src}, {kind:'ai',src:safeMedia(v.aiAudioUrl)}].filter(t=>t.src);
  const [trackIndex,setTrackIndex]=useState(0);
  const track=tracks[trackIndex];
  const audioKey=revision+':'+track?.kind+':'+marker(track?.src||'');
  const cues=v.narrationTimings?.[track?.kind];
  const synced=track && Array.isArray(cues)&&cues.length===paragraphs.length&&cues.every((c,i)=>
    c?.paragraphId==='para-'+i && Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=0&&c.end>c.start&&(!i||c.start>=cues[i-1].end));
  const [highlight,setHighlight]=useState(-1);
  const [follow,setFollow]=useState(false);
  useEffect(()=>{
    if(!synced||!follow||highlight<0)return;
    body.current.children[highlight]?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  },[highlight,follow,synced]);
  useEffect(()=>{
    if(!follow)return;
    const stop=e=>{if(!bar.current?.contains(e.target))setFollow(false)};
    const events=['wheel','touchstart','keydown','pointerdown'];
    events.forEach(e=>window.addEventListener(e,stop));
    return ()=>events.forEach(e=>window.removeEventListener(e,stop));
  },[follow]);
  function change(values){
    const p={...prefs,...values};setPrefs(p);save('preferences',p);
  }
  async function share(){
    const url=location.origin+'/ur/articles/'+encodeURIComponent(publicSlug);
    setCopy('');setMessage('');
    if(navigator.share){
      try{await navigator.share({title:v.title,url});return}catch(e){if(e.name==='AbortError')return}
    }
    try{await navigator.clipboard.writeText(url);setMessage('ربط نقل ہو گیا۔')}catch{setCopy(url)}
  }
  const restore=useRef(0);
  function exit(){
    if(document.fullscreenElement===root.current)document.exitFullscreen().catch(()=>{});
    setFocus(false);
  }
  useLayoutEffect(()=>{
    if(!focus)return;
    const el=root.current;
    el.scrollTop=restore.current;
    const key=e=>{if(e.key==='Escape')exit()};
    const fullscreen=()=>{if(!document.fullscreenElement)setFocus(false)};
    document.addEventListener('keydown',key);
    document.addEventListener('fullscreenchange',fullscreen);
    return ()=>{
      const offset=el.scrollTop;
      document.removeEventListener('keydown',key);
      document.removeEventListener('fullscreenchange',fullscreen);
      requestAnimationFrame(()=>{if(el.isConnected)window.scrollBy({top:offset+el.querySelector('.lr-heading').offsetHeight+el.getBoundingClientRect().top,behavior:'instant'})});
    };
  },[focus]);
  function toggleFocus(){
    if(focus)return exit();
    restore.current=Math.max(0,-root.current.querySelector(".lr-bar").getBoundingClientRect().top);
    setFocus(true);
    if(document.fullscreenEnabled&&root.current.requestFullscreen)root.current.requestFullscreen().catch(()=>{});
  }
  const nastaliq=prefs.font==='nastaliq';
  return <section className="majlis" ref={root} data-theme={prefs.theme} data-focus={focus} lang="ur" dir="rtl" aria-label="محفلِ مطالعہ">
    <div className="lr-heading">
      <nav aria-label="مقام"><LocalLink to="">صفحہ اول</LocalLink> ‹ <LocalLink to="articles">مضامین</LocalLink> ‹ محفلِ مطالعہ</nav>
      <h1>{v.title}</h1>
      <div className="lr-meta">{author}{item.category&&<> · {localizedLabel(item.category,'ur')}</>}
        {item.publishedAt&&<> · {new Date(item.publishedAt).toLocaleDateString('ur-PK')}</>}
        {words>0&&<> · تقریباً {Math.ceil(words/150)} منٹ مطالعہ</>}
      </div>
      {item.accessSource==='membership'&&<Notice>آپ کی رکنیت میں شامل ہے۔</Notice>}
      {v.summary&&<p>{v.summary}</p>}
      <div className="lr-actions">
        <button aria-pressed={saved} onClick={()=>{
          if(save(id+':bookmark',!saved)){setSaved(!saved);setMessage(saved?'نشان ہٹا دیا گیا۔':'اس آلے پر محفوظ ہو گیا۔')}
          else setMessage('اس آلے پر محفوظ نہیں ہو سکا۔');
        }}><Bookmark size={17} fill={saved?'currentColor':'none'}/>{saved?'محفوظ ہے':'محفوظ کریں'}</button>
        {publicSlug&&<button onClick={share}><Share2 size={17}/>شیئر کریں</button>}
      </div>
      <span aria-live="polite">{message}</span>
      {copy&&<input readOnly aria-label="مضمون کا ربط" dir="ltr" onFocus={e=>e.target.select()} value={copy}/>}
    </div>
    <div ref={bar} className="lr-bar">
      <div className="lr-actions">
        <button aria-expanded={options} onClick={()=>setOptions(!options)}><Settings2 size={17}/>ترتیبات</button>
        <button onClick={toggleFocus}>{focus?<Minimize2 size={17}/>:<Maximize2 size={17}/>}{focus?'واپس جائیں':'یکسوئی'}</button>
        <span dir="ltr">{progress}%</span>
      </div>
      {options&&<Controls prefs={prefs} change={change}/>}
      {tracks.length>1?<select aria-label="آواز" value={trackIndex} onChange={e=>{setHighlight(-1);setTrackIndex(Number(e.target.value))}}>
        <option value="0">انسانی آواز</option><option value="1">مصنوعی ذہانت کی آواز</option></select>:track?.kind==='ai'&&'مصنوعی ذہانت کی آواز'}
      <Player key={audioKey} track={track} storageKey={audioKey} onTime={time=>{if(synced)setHighlight(cues.findIndex(c=>time>=c.start&&time<c.end))}}/>
      {synced&&<label><input type="checkbox" checked={follow} onChange={e=>setFollow(e.target.checked)}/>آواز کے ساتھ متن آگے بڑھائیں</label>}
      <progress aria-label="مطالعے کی پیش رفت" value={progress} max="100"/>
    </div>
    <div ref={body} className="reading-body" id="excerpt" style={{'--lr-font':nastaliq?'"Noto Nastaliq Urdu",serif':'"Noto Naskh Arabic",serif','--lr-size':prefs.size+'px','--lr-line':(nastaliq?[2.4,2.7,3.1]:[1.8,2.1,2.5])[prefs.spacing]}}>
      {text?paragraphs.map((p,i)=><p id={'para-'+i} key={i} className={synced&&i===highlight?'speaking':''}>{p}</p>):<p>مکمل تحریر ابھی شامل نہیں کی گئی۔</p>}
    </div>
    <nav className="lr-links" aria-label="مزید مضامین">
      {prev&&<LocalLink to={'articles/'+prev}>→ پچھلا مضمون</LocalLink>}
      <LocalLink to={account?'account?tab=articles':'articles'}>{account?'میرے مضامین':'تمام مضامین'}</LocalLink>
      {next&&<LocalLink to={'articles/'+next}>اگلا مضمون ←</LocalLink>}
    </nav>
  </section>;
}

export function LockedArticle({item,v}){
  const author=useAuthor('ur').name;
  return <section className="lr-locked">
    <h1>{v.title}</h1>
    <p>{author}{item.category&&' · '+localizedLabel(item.category,'ur')}</p>
    {v.summary&&<p>{v.summary}</p>}
    <div id="excerpt" className="reading-body" dir="rtl" lang="ur">
      {v.body ? v.body.split(/\n\n+/).map((line,i)=><p key={i}>{line}</p>) : <p>خریداری کے بعد مکمل مضمون دستیاب ہوگا۔</p>}
    </div>
    <Notice>یہ بامعاوضہ مضمون ہے۔ ایک بار خریداری کے بعد مکمل تحریر پڑھیں اور آڈیو سنیں۔</Notice>
    <Purchase item={item}/>
  </section>;
}
