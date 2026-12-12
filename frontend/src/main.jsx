import {AuthorProvider} from './author-context';
import './author-editor.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useParams, useLocation } from 'react-router-dom';
import { AppProvider } from './context';
import { Layout } from './ui';
import { Home, Catalogue, ContentPage, About, Contact, Account, OrderPage, PurchasedArticlePage, NotFound } from './pages';
import { AuthPage, EmailAction } from './auth';
import { LibraryPage } from './library';
import './styles.css';
import './literary.css';
import './readability.css';
import './sunlit.css';
import './admin-portal.css';
import './brand.css';
import './english-ornate.css';
import './english-public.css';
import './urdu-library.css';
import {AdminPortal,preferredLanguage} from './admin-portal';
function LocalWebsite() {
  const { lang } = useParams();
  if (!['en', 'ur'].includes(lang)) return <Navigate to="/en" replace/>;
  return <Layout lang={lang}><Routes>
    <Route index element={<Home/>}/><Route path="books" element={<Catalogue kind="books"/>}/><Route path="articles" element={<Catalogue kind="articles"/>}/><Route path="blogs" element={<Catalogue kind="blogs"/>}/><Route path="videos" element={<Catalogue kind="videos"/>}/>
    <Route path="books/:slug" element={<ContentPage kind="books"/>}/><Route path="articles/purchased/:id" element={<PurchasedArticlePage/>}/><Route path="articles/:slug" element={<ContentPage kind="articles"/>}/><Route path="blogs/:slug" element={<ContentPage kind="blogs"/>}/><Route path="pages/:slug" element={<ContentPage kind="pages"/>}/><Route path="videos/:slug" element={<ContentPage kind="videos"/>}/>
    <Route path="about" element={<About/>}/><Route path="contact" element={<Contact/>}/>
    <Route path="sign-in" element={<AuthPage key="login" mode="login"/>}/><Route path="login" element={<AuthPage key="reader-login" mode="login"/>}/><Route path="sign-up" element={<AuthPage key="register" mode="register"/>}/><Route path="forgot-password" element={<AuthPage key="forgot" mode="forgot"/>}/>
    <Route path="verify-email" element={<EmailAction key="verify" mode="verify"/>}/><Route path="reset-password" element={<EmailAction key="reset" mode="reset"/>}/>
    <Route path="account" element={<Account/>}/><Route path="library" element={<LibraryPage/>}/><Route path="orders/:id" element={<OrderPage/>}/><Route path="*" element={<NotFound/>}/>
  </Routes></Layout>;
}
function PreferredLanguageRedirect(){
  let lang='en';try{if(window.localStorage.getItem('manzar-language')==='ur')lang='ur';}catch{}
  return <Navigate to={`/${lang}`} replace/>;
}
function PublicAlias({path}){const location=useLocation();return <Navigate to={`/${preferredLanguage()}/${path}${location.search}`} replace/>;}
function LegacyAdmin(){const {lang}=useParams(),location=useLocation(),params=new URLSearchParams(location.search);params.set('lang',lang==='ur'?'ur':'en');return <Navigate to={`/admin/dashboard?${params}`} replace/>;}
createRoot(document.getElementById('root')).render(<BrowserRouter><AppProvider><AuthorProvider><Routes><Route path="/" element={<PreferredLanguageRedirect/>}/><Route path="/login" element={<PublicAlias path="login"/>}/><Route path="/account" element={<PublicAlias path="account"/>}/><Route path="/admin/*" element={<AdminPortal/>}/><Route path="/:lang/admin/*" element={<LegacyAdmin/>}/><Route path="/:lang/*" element={<LocalWebsite/>}/></Routes></AuthorProvider></AppProvider></BrowserRouter>);
