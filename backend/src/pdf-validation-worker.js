import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parentPort, workerData } from 'node:worker_threads';
import { PDFDocument, PDFDict, PDFArray, PDFName, PDFRawStream, PDFNumber, PDFNull, EncryptedPDFError } from 'pdf-lib';

const blocked = new Map();
for (const [reason,names] of Object.entries({
  SCRIPT:['JS','JavaScript'], FORM:['XFA','AcroForm','SubmitForm','ImportData'],
  ATTACHMENT:['EmbeddedFiles','EmbeddedFile','AF','FileAttachment'],
  LAUNCH:['Launch'], MEDIA:['RichMedia','Rendition','Movie','Sound'],
  ACTION:['OpenAction','AA','GoToR','GoToE'],
})) for (const name of names) blocked.set(name,reason);

// A catalog destination array selects a local page and view. Never allow an action dictionary.
const views = new Map(Object.entries({Fit:0,FitB:0,FitH:1,FitV:1,FitBH:1,FitBV:1,XYZ:3,FitR:4}));
function localView(value,pages) {
  if (!(value instanceof PDFArray) || !pages.has(value.get(0))) return false;
  const view=value.get(1);
  if (!(view instanceof PDFName) || views.get(view.decodeText()) !== value.size()-2) return false;
  return value.asArray().slice(2).every(n=>n===PDFNull || (n instanceof PDFNumber && Number.isFinite(n.asNumber())));
}

async function inspect() {
  const bytes=await readFile(workerData);
  if (!/^%PDF-(1\.[0-9]|2\.0)/.test(bytes.toString('ascii',0,8))) return {error:'HEADER'};
  if (!bytes.subarray(-1024).includes(Buffer.from('%%EOF'))) return {error:'INCOMPLETE'};
  const doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
  if (doc.isEncrypted || doc.context.trailerInfo.Encrypt) return {error:'ENCRYPTED'};
  const pageCount=doc.getPageCount();
  if (pageCount<1 || pageCount>2000) return {error:'PAGES'};
  const pages=new Set(doc.getPages().map(page=>page.ref));
  const visited=new Set(),pending=doc.context.enumerateIndirectObjects().map(([,value])=>value);
  let action=false;
  while (pending.length) {
    const item=pending.pop();
    if (!item || visited.has(item)) continue;
    visited.add(item);
    if (visited.size>200000) return {error:'COMPLEX'};
    if (item instanceof PDFName) {
      const reason=blocked.get(item.decodeText());
      if (reason==='ACTION') action=true; // Prefer a more specific nested script or launch error.
      else if (reason) return {error:reason};
    }
    if (item instanceof PDFRawStream) pending.push(item.dict);
    if (item instanceof PDFDict) for (const [key,value] of item.entries()) {
      pending.push(value);
      if (item===doc.catalog && key.decodeText()==='OpenAction' && localView(doc.context.lookup(value),pages)) continue;
      pending.push(key);
    }
    if (item instanceof PDFArray) for (const value of item.asArray()) pending.push(value);
  }
  if (action) return {error:'ACTION'};
  return {pageCount,sha256:createHash('sha256').update(bytes).digest('hex')};
}

try {
  parentPort.postMessage(await inspect());
} catch (error) {
  // pdf-lib 1.17 can return a plain Error without the subclass prototype.
  const encrypted = error instanceof EncryptedPDFError || error?.message === new EncryptedPDFError().message;
  parentPort.postMessage({error:encrypted?'ENCRYPTED':'CORRUPT'});
}
