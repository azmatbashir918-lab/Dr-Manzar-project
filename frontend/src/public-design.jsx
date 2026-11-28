import React from 'react';

export function LibraryLight(){
  return <div className="public-library-light" aria-hidden="true">
    <svg className="public-sunbeams" viewBox="0 0 1200 800" preserveAspectRatio="none"><g fill="none" stroke="#ffe0a0" strokeWidth="2"><path d="M950 0 80 800M1020 0 300 800M1100 0 550 800"/></g></svg>
    {Array.from({length:7},(_,i)=><i key={i} className={`public-dust dust-${i}`}/>)}
  </div>;
}
