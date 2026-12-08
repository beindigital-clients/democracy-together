import { describe, expect, it } from 'vitest';
import {
  ACCEPT_ATTRIBUTE,
  MAX_FILE_BYTES,
  checkUploadFile,
  checkVersionFile,
  formatSize,
  uploadName,
} from './upload-check';

describe('checkUploadFile', () => {
  it('accepts a listed extension within the size limit', () => {
    expect(checkUploadFile({ name: 'rapport.pdf', size: 1000 })).toBeNull();
    expect(checkUploadFile({ name: 'Budget.XLSX', size: 1000 })).toBeNull();
  });

  it('accepts exactly 50 MB and refuses one byte more', () => {
    expect(MAX_FILE_BYTES).toBe(50 * 1024 * 1024);
    expect(checkUploadFile({ name: 'a.pdf', size: MAX_FILE_BYTES })).toBeNull();
    expect(checkUploadFile({ name: 'a.pdf', size: MAX_FILE_BYTES + 1 })).toBe(
      'FILE_TOO_LARGE',
    );
  });

  it('refuses an empty file', () => {
    expect(checkUploadFile({ name: 'a.pdf', size: 0 })).toBe('FILE_EMPTY');
  });

  it('refuses an extension that is not on the shared list', () => {
    expect(checkUploadFile({ name: 'run.exe', size: 10 })).toBe(
      'FILE_TYPE_NOT_ALLOWED',
    );
    expect(checkUploadFile({ name: 'sans-extension', size: 10 })).toBe(
      'FILE_TYPE_NOT_ALLOWED',
    );
  });

  it('refuses a name with nothing usable left', () => {
    expect(checkUploadFile({ name: '...', size: 10 })).toBe('INVALID_NAME');
    expect(checkUploadFile({ name: '', size: 10 })).toBe('INVALID_NAME');
  });

  it('checks the extension after the name is cleaned', () => {
    // The server strips path separators: the extension is read after that.
    expect(checkUploadFile({ name: '../../plan.pdf', size: 10 })).toBeNull();
  });
});

describe('checkVersionFile', () => {
  it('accepts a file of the same format as the document', () => {
    expect(
      checkVersionFile({ name: 'v2.PDF', size: 10 }, 'rapport.pdf'),
    ).toBeNull();
  });

  it('treats .jpg and .jpeg as the same format, in both directions', () => {
    expect(
      checkVersionFile({ name: 'photo.jpeg', size: 10 }, 'photo.jpg'),
    ).toBeNull();
    expect(
      checkVersionFile({ name: 'photo.JPG', size: 10 }, 'photo.jpeg'),
    ).toBeNull();
  });

  it('still refuses a real format change between images', () => {
    expect(checkVersionFile({ name: 'photo.png', size: 10 }, 'photo.jpg')).toBe(
      'FILE_OTHER_FORMAT',
    );
  });

  it('refuses another format', () => {
    expect(checkVersionFile({ name: 'v2.docx', size: 10 }, 'rapport.pdf')).toBe(
      'FILE_OTHER_FORMAT',
    );
  });

  it('keeps the plain upload refusals first', () => {
    expect(checkVersionFile({ name: 'v2.pdf', size: 0 }, 'rapport.pdf')).toBe(
      'FILE_EMPTY',
    );
  });
});

describe('uploadName', () => {
  it('removes path separators and leading dots', () => {
    expect(uploadName({ name: 'C:\\docs\\rapport.pdf' })).toBe(
      'C:docsrapport.pdf',
    );
    expect(uploadName({ name: '..rapport.pdf' })).toBe('rapport.pdf');
    expect(uploadName({ name: '  note.txt ' })).toBe('note.txt');
  });
});

describe('ACCEPT_ATTRIBUTE', () => {
  it('lists dotted extensions for the file input', () => {
    const parts = ACCEPT_ATTRIBUTE.split(',');
    expect(parts).toContain('.pdf');
    expect(parts.every((e) => e.startsWith('.'))).toBe(true);
  });
});

describe('formatSize', () => {
  it('writes bytes, kilo, mega and giga in French', () => {
    expect(formatSize(0)).toBe('0\u00a0o');
    expect(formatSize(512)).toBe('512\u00a0o');
    expect(formatSize(1536)).toBe('1,5\u00a0Ko');
    expect(formatSize(48 * 1024 * 1024)).toBe('48\u00a0Mo');
    expect(formatSize(3 * 1024 ** 3)).toBe('3\u00a0Go');
  });

  it('returns nothing for a value that is not a size', () => {
    expect(formatSize(-1)).toBe('');
    expect(formatSize(Number.NaN)).toBe('');
  });
});
