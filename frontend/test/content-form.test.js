import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankContent,cleanContent,normalizeSlug} from '../src/content-form.js';

test('admin slug accepts the reported uppercase example and pasted titles',()=>{
  assert.equal(normalizeSlug('My-first-article'),'my-first-article');
  assert.equal(normalizeSlug('  My First_Article!  '),'my-first-article');
  assert.equal(normalizeSlug('Café & Stories'),'cafe-stories');
  assert.equal(normalizeSlug('article-',false),'article-');
  assert.equal(normalizeSlug('article-'),'article');
});
test('saving accepts free-form names, Urdu and automatic links from titles',()=>{
  const form=blankContent();form.slug='My First Article-';form.translations.en.title='Article';
  assert.equal(cleanContent(form).slug,'my-first-article');
  assert.equal(form.slug,'My First Article-');
  assert.match(normalizeSlug('a'.repeat(119)+'--b'),/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  form.slug='!!!';assert.equal(cleanContent(form).slug,'page-21-21-21');
  form.slug='میری پہلی کتاب';assert.equal(cleanContent(form).slug,'میری-پہلی-کتاب');
  form.slug='';form.translations.en.title='A Title, Any Style!';assert.equal(cleanContent(form).slug,'a-title-any-style');
});
test('paid article draft saves the displayed default currency and public preview separately',()=>{
  const form=blankContent();form.slug='paid-article';form.paid=true;form.priceMinor=500;form.translations.en.title='Paid article';form.translations.en.preview='Public preview';form.translations.en.body='Private full text';
  const data=cleanContent(form);assert.equal(data.currency,'usd');assert.equal(data.translations.en.preview,'Public preview');assert.equal(data.translations.en.body,'Private full text');
});
