import React,{createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {useLocation} from 'react-router-dom';
import {api} from './api';
import {authorName} from './author-profile';

const AuthorContext=createContext({item:null,loading:false,error:'',refresh:()=>{}});
export function AuthorProvider({children}){
  const location=useLocation(),controller=useRef(null);
  const [state,setState]=useState({item:null,loading:true,error:''});
  const refresh=useCallback(async()=>{
    controller.current?.abort();const request=new AbortController();controller.current=request;
    setState(previous=>({...previous,loading:true}));
    try{const {item}=await api('/content/pages/about',{signal:request.signal});if(!request.signal.aborted)setState({item,loading:false,error:''});}
    catch(error){if(!request.signal.aborted)setState(previous=>({item:error.status===404?null:previous.item,loading:false,error:error.status===404?'':error.message}));}
  },[]);
  useEffect(()=>{refresh();return()=>controller.current?.abort();},[location.pathname,refresh]);
  useEffect(()=>{
    const visible=()=>{if(document.visibilityState==='visible')refresh();};
    const stored=event=>{if(event.key==='manzar-author-updated')refresh();};
    window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);
    window.addEventListener('manzar-author-published',refresh);window.addEventListener('storage',stored);
    return()=>{window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);window.removeEventListener('manzar-author-published',refresh);window.removeEventListener('storage',stored);};
  },[refresh]);
  return <AuthorContext.Provider value={{...state,refresh}}>{children}</AuthorContext.Provider>;
}
export function useAuthor(lang='en'){
  const value=useContext(AuthorContext);
  return {...value,name:authorName(value.item,lang),data:{item:value.item}};
}
