import multer from 'multer';
import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import { resolve, extname, basename } from 'node:path';
import { mkdir, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { existsSync, createWriteStream } from 'node:fs';
import { transaction } from './db.js';

export const BOOK_MAX_BYTES = 150 * 1024 * 1024;
const fail = (status, message) => Object.assign(new Error(message), { status });
const errors = {
  HEADER: 'This file does not start with a supported PDF header. Export it as PDF.',
  INCOMPLETE: 'The PDF is incomplete. Check the original file and upload it again.',
  CORRUPT: 'The PDF structure could not be read. Export a fresh PDF from the original.',
  ENCRYPTED: 'This PDF is encrypted. Choose an unencrypted original.',
  PAGES: 'Choose a PDF with 1 to 2,000 pages.',
  COMPLEX: 'This PDF has too many objects. Split the book into smaller volumes.',
  SCRIPT: 'The PDF contains JavaScript. Export a copy without scripts.',
  FORM: 'The PDF contains form features. Export a flat copy without forms.',
  ATTACHMENT: 'The PDF contains attached files. Export a copy without attachments.',
  LAUNCH: 'The PDF contains a launch action. Remove it before uploading.',
  MEDIA: 'The PDF contains interactive media. Export a copy without multimedia.',
  ACTION: 'The PDF contains an unsupported automatic or external action. Remove actions before uploading.',
};
function validatePdf(path, requestId) {
  return new Promise((resolveResult, reject) => {
    const worker = new Worker(new URL('./pdf-validation-worker.js', import.meta.url), {
      workerData: path, resourceLimits: { maxOldGenerationSizeMb: 256 },
    });
    const timer = setTimeout(() => { worker.terminate(); reject(fail(422, 'PDF validation exceeded its processing limit')); }, 15000);
    worker.once('message', result => {
      clearTimeout(timer); worker.terminate();
      if (!result.error) return resolveResult(result);
      const reason = Object.hasOwn(errors,result.error) ? result.error : 'CORRUPT';
      console.warn(JSON.stringify({event:'pdf_rejected',requestId,reason}));
      reject(fail(422, errors[reason]));
    });
    worker.once('error', () => { clearTimeout(timer); reject(fail(422, 'PDF could not be validated')); });
    worker.once('exit', code => { clearTimeout(timer); if (code !== 0) reject(fail(422, 'PDF validation stopped')); });
  });
}
export function createPrivateBookHandlers({ db, directory, audit, storage }) {
  const root = resolve(directory || 'data/private-books');
  const metadata = row => ({ id: row.id, bookId: row.book_id, language: row.language, mimeType: 'application/pdf',
    bytes: row.bytes, pageCount: row.page_count, sha256: row.sha256, createdAt: row.created_at });
  // Stream into private storage. No database reference exists until validation succeeds.
  const disk = {
    _handleFile(req, file, done) {
      const path = resolve(root, randomUUID() + '.pdf');
      const output = createWriteStream(path, { flags: 'wx', mode: 0o600 });
      pipeline(file.stream, output).then(
        () => done(null, { path, size: output.bytesWritten }),
        async error => {
          if (error.code !== 'EEXIST') await unlink(path).catch(() => {});
          done(error);
        }
      );
    },
    _removeFile(req, file, done) {
      unlink(file.path).then(() => done(null), done);
    },
  };
  // Busboy fires its size limit event at equality, so allow the last legal byte.
  const parse = multer({ storage: disk, limits: { fileSize: BOOK_MAX_BYTES + 1, files: 1, fields: 0, parts: 2 },
    fileFilter(req, file, next) {
      if (file.mimetype !== 'application/pdf' || extname(file.originalname).toLowerCase() !== '.pdf') return next(fail(415, 'Upload a PDF with matching filename and application/pdf content type'));
      next(null, true);
    },
  }).single('document');
  let active = 0;
  async function admission(req, res, next) {
    if (!['en', 'ur'].includes(req.params.language)) return next(fail(400, 'Book language must be en or ur'));
    const book = await db.one('content',{id:req.params.bookId,kind:'books',removed_at:null});
    if (!book) return next(fail(404, 'Book not found'));
    if (active >= 2) return next(fail(429, 'Book validation is busy. Try again shortly.'));
    active++;
    let released = false;
    req.releaseBookSlot = () => { if (!released) { active--; released = true; } };
    res.once('finish', req.releaseBookSlot);
    res.once('close', () => { if (!req.validatingBook) req.releaseBookSlot(); });
    await mkdir(root, { recursive: true, mode: 0o700 });
    next();
  }
  function multipart(req, res, next) {
    if (!req.is('multipart/form-data')) return next(fail(415, 'Use multipart/form-data with one document file'));
    parse(req, res, error => {
      if (error instanceof multer.MulterError) return next(fail(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400,
        error.code === 'LIMIT_FILE_SIZE' ? 'Book exceeds the 150 MiB limit' : 'Upload one document and no additional fields'));
      next(error);
    });
  }
  async function upload(req, res) {
    if (!req.file) throw fail(400, 'A non-empty PDF is required');
    req.validatingBook = true;
    const { path, size: bytes } = req.file;
    const filename = basename(path), id = filename.slice(0, -4);
    let stored = false, uploaded = false;
    try {
      if (bytes > BOOK_MAX_BYTES) throw fail(413, 'Book exceeds the 150 MiB limit');
      if (!bytes) throw fail(400, 'A non-empty PDF is required');
      const { pageCount, sha256 } = await validatePdf(path, req.requestId);
      if (res.destroyed) throw fail(400, 'Upload cancelled');
      await storage?.put('books',filename,path);
      uploaded = Boolean(storage);
      await transaction(db, async () => {
        await db.insert('private_book_files',{id,book_id:req.params.bookId,language:req.params.language,filename,bytes,page_count:pageCount,sha256,uploaded_by:req.user.id,created_at:Date.now()});
        await audit(req.user.id, 'book.file.upload', id);
      });
      stored = true;
      res.status(201).json({ file: metadata(await db.one('private_book_files',{id})) });
    } finally {
      if (path && !stored) {
        await unlink(path).catch(() => {});
        if (uploaded) await storage.remove('books',filename).catch(() => {});
      }
      req.validatingBook = false; req.releaseBookSlot();
    }
  }
  async function list(req, res) {
    if (!await db.one('content',{id:req.params.bookId,kind:'books',removed_at:null})) throw fail(404, 'Book not found');
    res.json({ items: (await db.many('private_book_files',{book_id:req.params.bookId,removed_at:null},{sort:{created_at:-1},limit:100})).map(metadata) });
  }
  async function download(req, res, next) {
    const row = await db.one('private_book_files',{id:req.params.fileId,book_id:req.params.bookId,removed_at:null});
    if (!row) return next(fail(404, 'Book file not found'));
    await storage?.ensure('books',row.filename,resolve(root,row.filename));
    await audit(req.user.id, 'book.file.staff_download', row.id);
    res.set({ 'Cache-Control': 'private, no-store', 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="book-${row.language}.pdf"` });
    res.sendFile(resolve(root, row.filename), { cacheControl: false, dotfiles: 'deny' }, error => { if (error) next(error); });
  }
  async function validateReferences(kind, id, data) {
    const entries = Object.entries(data.digitalFileIds || {});
    if (entries.length && kind !== 'books') throw fail(400, 'Private book editions can only be attached to books');
    for (const [language, fileId] of entries) {
      const row = await db.one('private_book_files',{id:fileId,book_id:id,language,removed_at:null});
      if(row)await storage?.ensure('books',row.filename,resolve(root,row.filename));
      if (!row || !existsSync(resolve(root, row.filename))) throw fail(400, 'Private book file must exist and belong to this book and language');
    }
  }
  return { admission, multipart, upload, list, download, validateReferences };
}
