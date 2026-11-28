import React, { createContext, useContext, useEffect, useState, startTransition } from 'react';
import {useNavigate} from 'react-router-dom';
import { api, setCsrf } from './api';
export const AppContext = createContext(null);
export function AppProvider({ children }) {
  const navigate=useNavigate();
  const [user, setUser] = useState(null), [authLoading, setAuthLoading] = useState(true);
  const [online, setOnline] = useState(null);
  function acceptSession(data) { setUser(data.user); setCsrf(data.csrfToken); }
  useEffect(() => {
    const expired=()=>{setUser(null);setCsrf('');};
    const otherLogout=event=>{if(event.key==='manzar-logout')expired();};
    const restored=event=>{if(event.persisted){expired();setAuthLoading(true);api('/auth/me').then(acceptSession).catch(()=>{}).finally(()=>setAuthLoading(false));}};
    window.addEventListener('manzar-session-expired',expired);
    window.addEventListener('storage',otherLogout);window.addEventListener('pageshow',restored);
    api('/auth/me').then(acceptSession).catch(() => {}).finally(() => setAuthLoading(false));
    api('/health').then(() => setOnline(true)).catch(() => setOnline(false));
    return()=>{window.removeEventListener('manzar-session-expired',expired);window.removeEventListener('storage',otherLogout);window.removeEventListener('pageshow',restored);};
  }, []);
  async function logout(destination='/') {
    try{await api('/auth/logout', { method: 'POST' });}catch(e){if(e.status!==401)throw e;}
    setCsrf('');try{localStorage.setItem('manzar-logout',String(Date.now()));}catch{}
    // Clear identity and change routes in the same transition. A protected page
    // must not redirect an already signed-out account before logout navigation.
    startTransition(()=>{setUser(null);navigate(destination,{replace:true});});
  }
  return <AppContext.Provider value={{ user, setUser, authLoading, acceptSession, logout, online }}>{children}</AppContext.Provider>;
}
export const useApp = () => useContext(AppContext);
