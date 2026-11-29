export function cropRectangle(width,height,zoom=1,x=50,y=50){
  const base=Math.min(width,height*.8),w=base/zoom,h=w/.8;
  return {x:(width-w)*x/100,y:(height-h)*y/100,width:w,height:h};
}
