import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AUTHOR_NAMES,authorName} from '../src/author-profile.js';
import {cropRectangle} from '../src/photo-crop.js';
import {cleanContent,contentPayload} from '../src/content-form.js';

test('author names retain exact defaults and do not substitute an English name for missing Urdu',()=>{
  assert.equal(AUTHOR_NAMES.en,'Dr/Surgeon Manzar Ul Haque');assert.equal(AUTHOR_NAMES.ur,'جراح منظر الحق');
  const item={translations:{en:{authorName:'Edited English name'}}};
  assert.equal(authorName(item,'en'),'Edited English name');assert.equal(authorName(item,'ur'),AUTHOR_NAMES.ur);
  assert.equal(authorName({translations:{en:{authorName:'  '}}},'en'),AUTHOR_NAMES.en);
});

test('portrait crop remains inside landscape/portrait/square images at zoom and positioning extremes',()=>{
  for(const [w,h] of [[800,400],[400,800],[500,500]])for(const zoom of [1,1.5,3])for(const x of [0,50,100])for(const y of [0,50,100]){
    const c=cropRectangle(w,h,zoom,x,y);
    assert.ok(c.x>=0&&c.y>=0);assert.ok(c.x+c.width<=w+.001&&c.y+c.height<=h+.001);assert.ok(Math.abs(c.width/c.height-.8)<.001);
  }
});

test('editing a legacy author record preserves bilingual content, narration and additive fields while removing a photo reference',()=>{
  const item={id:'existing-id',kind:'pages',slug:'about',status:'published',coverUrl:'https://example.com/existing.jpg',translations:{en:{title:'Existing heading',summary:'Existing intro',body:'Original biography',audioUrl:'https://example.com/old.mp3',authorName:'Saved name',qualifications:'Existing qualifications'},ur:{title:'اصل عنوان',summary:'اصل تعارف',body:'اصل سوانح',audioUrl:'https://example.com/ur.mp3'}}};
  const result=cleanContent({...contentPayload(item),coverUrl:''});
  assert.equal(result.status,'draft');assert.equal(result.coverUrl,undefined);assert.deepEqual(result.translations,item.translations);assert.equal(item.coverUrl,'https://example.com/existing.jpg');
});
