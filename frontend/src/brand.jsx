import React from 'react';

// Shared decorative mark; the adjacent wordmark/link provides its accessible name.
export function BrandMark({size=36,className='',strokeWidth,...props}){
  return <img src="/images/brand/gold-feather.png" width={size} height={size} className={`brand-mark ${className}`.trim()} alt="" aria-hidden="true" decoding="async" {...props}/>;
}
