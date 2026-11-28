import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localizedLabel,languageLabel,localizedError} from '../src/localization.js';
test('Urdu display labels preserve stored category keys and custom editorial content',()=>{
  assert.equal(localizedLabel('Travel','ur'),'سفرنامے');assert.equal(localizedLabel('Travel','en'),'Travel');assert.equal(localizedLabel('مصنف کا موضوع','ur'),'مصنف کا موضوع');assert.equal(localizedLabel('Custom topic','ur'),'Custom topic');assert.equal(localizedLabel('published','ur'),'شائع شدہ');assert.equal(languageLabel('en','ur'),'انگریزی');
});
test('Urdu errors retain actionable authentication, purchase and per-language publication guidance',()=>{
  assert.equal(localizedError('Invalid credentials','en'),'Invalid credentials');assert.equal(localizedError('Invalid credentials','ur'),'ای میل یا پاس ورڈ درست نہیں۔');assert.match(localizedError('You already own this article. Open My Articles to read it.','ur'),/میرے مضامین/);
  assert.equal(localizedError('translations.ur.audioUrl: Narration is required to publish this language','ur'),'اردو: اس زبان میں اشاعت کے لیے آڈیو ریکارڈنگ شامل کریں۔');assert.equal(localizedError('دونوں پاس ورڈ ایک جیسے نہیں ہیں۔','ur'),'دونوں پاس ورڈ ایک جیسے نہیں ہیں۔');
});
