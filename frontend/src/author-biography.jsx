import React from 'react';
import {AUTHOR_FIELDS,authorName} from './author-profile';
import {safeMedia} from './api';

export function AuthorDetails({variant,lang}){
  return AUTHOR_FIELDS.filter(([key])=>variant?.[key]?.trim()).map(([key,en,ur])=><section className="author-detail" key={key}><h3>{lang==='ur'?ur:en}</h3>{variant[key].split(/\n\n+/).map((text,index)=><p key={index}>{text}</p>)}</section>);
}
export function AuthorDraftPreview({item,lang}){
  const variant=item.translations?.[lang];
  return <article className="author-draft-preview reading-body" lang={lang} dir={lang==='ur'?'rtl':'ltr'}>
    <h2>{authorName(item,lang)}</h2>{safeMedia(item.coverUrl)&&<img className="author-preview-photo" src={safeMedia(item.coverUrl)} alt={authorName(item,lang)}/>}
    {!variant?<p>{lang==='ur'?'اس زبان میں مواد ابھی شامل نہیں کیا گیا۔':'Content has not been added in this language yet.'}</p>:<><p className="lead">{variant.summary}</p>{variant.body?.split(/\n\n+/).map((text,index)=><p key={index}>{text}</p>)}<AuthorDetails variant={variant} lang={lang}/></>}
  </article>;
}
