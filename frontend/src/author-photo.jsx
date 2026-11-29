import React,{useEffect,useRef,useState} from 'react';
import {api,safeMedia} from './api';
import {useText,ErrorMessage} from './ui';
import {cropRectangle} from './photo-crop';

const MAX_BYTES=5*1024*1024;
export function AuthorPhoto({value,onChange,onPending,disabled}){
  const t=useText(),canvas=useRef(null),objectUrl=useRef(null),generation=useRef(0);
  const [image,setImage]=useState(null),[zoom,setZoom]=useState(1),[x,setX]=useState(50),[y,setY]=useState(50),[error,setError]=useState(''),[working,setWorking]=useState(false);
  useEffect(()=>()=>{generation.current++;if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);},[]);
  useEffect(()=>{if(image&&canvas.current){const c=canvas.current,area=cropRectangle(image.naturalWidth,image.naturalHeight,zoom,x,y);c.getContext('2d').drawImage(image,area.x,area.y,area.width,area.height,0,0,c.width,c.height);}},[image,zoom,x,y]);
  function cancel(){generation.current++;if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);objectUrl.current=null;setImage(null);onPending(false);}
  function load(file){
    setError('');
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>MAX_BYTES){setError(t('Choose a JPEG, PNG or WebP image up to 5 MiB.','۵ MiB تک کی JPEG، PNG یا WebP تصویر منتخب کریں۔'));return;}
    cancel();const token=++generation.current,img=new Image(),url=URL.createObjectURL(file);objectUrl.current=url;onPending(true);
    img.onload=()=>{if(generation.current!==token)return;if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>24000000){cancel();setError(t('Choose an image up to 24 megapixels.','۲۴ میگا پکسل تک کی تصویر منتخب کریں۔'));return;}setZoom(1);setX(50);setY(50);setImage(img);};
    img.onerror=()=>{if(generation.current===token){cancel();setError(t('This image could not be read.','یہ تصویر کھولی نہیں جا سکی۔'));}};img.src=url;
  }
  async function adjust(){
    setWorking(true);setError('');onPending(true);
    try{const url=new URL(safeMedia(value),window.location.origin);const response=await fetch(url,{credentials:url.origin===window.location.origin?'same-origin':'omit',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error();load(await response.blob());}
    catch{onPending(false);setError(t('The existing photo cannot be cropped here. Upload its original JPEG, PNG or WebP file.','موجودہ تصویر یہاں تراشی نہیں جا سکتی۔ اصل JPEG، PNG یا WebP فائل اپ لوڈ کریں۔'));}
    finally{setWorking(false);}
  }
  async function apply(){
    setWorking(true);setError('');
    try{
      const area=cropRectangle(image.naturalWidth,image.naturalHeight,zoom,x,y),output=document.createElement('canvas');output.width=Math.max(1,Math.round(Math.min(1200,area.width)));output.height=Math.max(1,Math.round(output.width/.8));
      output.getContext('2d').drawImage(image,area.x,area.y,area.width,area.height,0,0,output.width,output.height);
      const blob=await new Promise(resolve=>output.toBlob(resolve,'image/webp',.9));if(!blob||blob.size>MAX_BYTES)throw Error(t('The cropped image exceeds the upload limit.','تراشی گئی تصویر کا حجم مقررہ حد سے زیادہ ہے۔'));
      const extension={'image/webp':'webp','image/png':'png','image/jpeg':'jpg'}[blob.type];
      if(!extension)throw Error(t('This browser could not prepare the cropped image.','یہ براؤزر تراشی گئی تصویر تیار نہیں کر سکا۔'));
      const body=new FormData();body.append('cover',blob,`author-portrait.${extension}`);const result=await api('/admin/uploads/covers',{method:'POST',body});onChange(result.cover.url);cancel();
    }catch(e){setError(e.message||t('Photo upload failed. Try again.','تصویر اپ لوڈ نہیں ہوئی۔ دوبارہ کوشش کریں۔'));}
    finally{setWorking(false);}
  }
  return <section className="author-photo-editor"><h2>{t('Author photograph','مصنف کی تصویر')}</h2><p>{t('Shared by both languages. JPEG, PNG or WebP, up to 5 MiB. Crop before uploading.','دونوں زبانوں میں ایک ہی تصویر دکھائی جائے گی۔ ۵ MiB تک JPEG، PNG یا WebP تصویر اپ لوڈ کرنے سے پہلے تراشیں۔')}</p><ErrorMessage error={error}/>
    {safeMedia(value)?<img className="author-preview-photo" src={safeMedia(value)} alt={t('Saved author photograph','مصنف کی محفوظ تصویر')}/>:<p>{t('No photograph selected.','کوئی تصویر منتخب نہیں کی گئی۔')}</p>}
    <div className="button-row"><label className="button secondary">{t('Choose photograph','تصویر منتخب کریں')}<input aria-label={t('Choose author photograph','مصنف کی تصویر منتخب کریں')} type="file" accept=".jpg,.jpeg,.png,.webp" disabled={disabled||working} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)load(file);}}/></label>
      {value&&<><button type="button" className="button secondary" disabled={disabled||working} onClick={adjust}>{t('Adjust crop','تصویر تراشیں')}</button><button type="button" className="text-button" disabled={disabled||working} onClick={()=>{cancel();onChange('');}}>{t('Remove photograph','تصویر ہٹائیں')}</button></>}
    </div>
    {image&&<div className="author-crop"><h3>{t('Crop preview','تراشی گئی تصویر کا پیش منظر')}</h3><canvas ref={canvas} width="320" height="400" role="img" aria-label={t('Portrait crop preview','تصویر تراشنے کا پیش منظر')}/><div className="author-crop-controls">
      <label>{t('Zoom','زوم')}<input type="range" aria-label={t('Photo zoom','تصویر کا زوم')} min="1" max="3" step="0.05" value={zoom} disabled={working} onChange={e=>setZoom(Number(e.target.value))}/></label>
      <label>{t('Horizontal position','افقی جگہ')}<input type="range" min="0" max="100" value={x} disabled={working} onChange={e=>setX(Number(e.target.value))}/></label>
      <label>{t('Vertical position','عمودی جگہ')}<input type="range" min="0" max="100" value={y} disabled={working} onChange={e=>setY(Number(e.target.value))}/></label>
      <button type="button" className="button" disabled={working||disabled} onClick={apply}>{working?t('Uploading…','اپ لوڈ ہو رہا ہے…'):t('Use cropped photo','تراشی گئی تصویر استعمال کریں')}</button><button type="button" className="text-button" disabled={working} onClick={cancel}>{t('Cancel crop','تراشنا منسوخ کریں')}</button>
    </div></div>}
    <small>{t('Save and publish to update the public photograph. Removing a photo keeps its stored file and earlier revisions intact.','عوامی تصویر بدلنے کے لیے مسودہ محفوظ کر کے شائع کریں۔ تصویر ہٹانے سے محفوظ فائل اور سابقہ نسخے حذف نہیں ہوتے۔')}</small>
  </section>;
}
