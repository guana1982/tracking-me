import { describe, expect, it } from 'vitest';
import {
  SHARED_SPACE_FILE_MAX_BYTES,
  SHARED_SPACE_STORAGE_MAX_BYTES,
  formatSharedSpaceBytes,
  uploadSharedSpaceFileSchema,
  createSharedSpaceNodeSchema,
  saveSharedSpaceNoteSchema,
  sharedSpaceAncestors,
  sharedSpaceDepth,
  sharedSpaceSubtreeHeight,
  sharedSpaceSubtreeIds,
  updateSharedSpaceNodeSchema,
  updateSharedSpaceTodoSchema,
} from '@budget/shared';
import { buildSpaceInviteEmail, sharedSpaceLink } from './shared-space-mail.js';
import { assertSpaceHasRoom, decodeSpaceFile } from './shared-space.service.js';
import { contentDisposition, servedMimeType } from '../routes/shared-space.routes.js';

// casa/
//   bollette/
//     2026/
//   spesa (todo)
// viaggi/
const tree = [
  { id: 'casa', parentId: null },
  { id: 'bollette', parentId: 'casa' },
  { id: '2026', parentId: 'bollette' },
  { id: 'spesa', parentId: 'casa' },
  { id: 'viaggi', parentId: null },
];

describe('shared space tree helpers', () => {
  it('lists the ancestors from the top down, without the node itself', () => {
    expect(sharedSpaceAncestors(tree, '2026').map((n) => n.id)).toEqual(['casa', 'bollette']);
    expect(sharedSpaceAncestors(tree, 'casa')).toEqual([]);
    expect(sharedSpaceAncestors(tree, null)).toEqual([]);
  });

  it('stops on a broken cycle instead of looping', () => {
    const broken = [
      { id: 'a', parentId: 'b' },
      { id: 'b', parentId: 'a' },
    ];
    expect(sharedSpaceAncestors(broken, 'a').map((n) => n.id)).toEqual(['a', 'b']);
  });

  it('collects a folder with everything inside it', () => {
    expect([...sharedSpaceSubtreeIds(tree, 'casa')].sort()).toEqual(['2026', 'bollette', 'casa', 'spesa']);
    expect([...sharedSpaceSubtreeIds(tree, 'viaggi')]).toEqual(['viaggi']);
  });

  it('measures depth from the top and height below a folder', () => {
    expect(sharedSpaceDepth(tree, null)).toBe(0);
    expect(sharedSpaceDepth(tree, 'casa')).toBe(1);
    expect(sharedSpaceDepth(tree, '2026')).toBe(3);
    expect(sharedSpaceSubtreeHeight(tree, 'casa')).toBe(2);
    expect(sharedSpaceSubtreeHeight(tree, 'spesa')).toBe(0);
  });
});

describe('shared space schemas', () => {
  it('accepts folders, notes and lists, trimming the name', () => {
    expect(createSharedSpaceNodeSchema.parse({ type: 'FOLDER', name: '  Casa ' })).toEqual({ type: 'FOLDER', name: 'Casa' });
    expect(createSharedSpaceNodeSchema.safeParse({ type: 'FILE', name: 'x' }).success).toBe(false);
    expect(createSharedSpaceNodeSchema.safeParse({ type: 'NOTE', name: '   ' }).success).toBe(false);
  });

  it('needs something to change on a node or a todo', () => {
    expect(updateSharedSpaceNodeSchema.safeParse({}).success).toBe(false);
    expect(updateSharedSpaceNodeSchema.safeParse({ parentId: null }).success).toBe(true);
    expect(updateSharedSpaceTodoSchema.safeParse({}).success).toBe(false);
    expect(updateSharedSpaceTodoSchema.safeParse({ done: true }).success).toBe(true);
  });

  it('saves an empty note but requires the version it started from', () => {
    expect(saveSharedSpaceNoteSchema.safeParse({ content: '', version: 3 }).success).toBe(true);
    expect(saveSharedSpaceNoteSchema.safeParse({ content: 'ciao' }).success).toBe(false);
  });
});

describe('shared space invite email', () => {
  it('links straight to the space', () => {
    expect(sharedSpaceLink('https://app.example.com/', 'abc')).toBe('https://app.example.com/condivisi/abc');
  });

  it('names the inviter, the space and the Google account, escaping HTML', () => {
    const mail = buildSpaceInviteEmail({
      inviterName: 'Daniele',
      inviteeName: 'Fra',
      inviteeEmail: 'fra@gmail.com',
      spaceName: 'Casa <3',
      link: 'https://app.example.com/condivisi/abc',
    });
    expect(mail.subject).toBe('Daniele ti ha invitato a "Casa <3" su Condivisi');
    expect(mail.text).toContain('fra@gmail.com');
    expect(mail.html).toContain('Casa &lt;3');
    expect(mail.html).not.toContain('Casa <3');
  });
});

describe('shared space files', () => {
  const MB = 1024 * 1024;

  it('decodes base64 and refuses empty, malformed or oversized files', () => {
    expect(decodeSpaceFile(Buffer.from('ciao').toString('base64')).toString()).toBe('ciao');
    expect(() => decodeSpaceFile('')).toThrow(/vuoto/);
    expect(() => decodeSpaceFile('not base64!')).toThrow(/non valido/);
    const big = Buffer.alloc(SHARED_SPACE_FILE_MAX_BYTES + 1).toString('base64');
    expect(() => decodeSpaceFile(big)).toThrow(/10 MB/);
  });

  it('keeps a space under its total', () => {
    expect(() => assertSpaceHasRoom(SHARED_SPACE_STORAGE_MAX_BYTES - MB, MB)).not.toThrow();
    expect(() => assertSpaceHasRoom(SHARED_SPACE_STORAGE_MAX_BYTES - MB, MB + 1)).toThrow(/Spazio pieno: restano 1 MB su 100 MB/);
  });

  it('cleans the file name and the declared type', () => {
    const parsed = uploadSharedSpaceFileSchema.parse({
      fileName: ' ../bolletta\nluce.pdf ',
      mimeType: 'Application/PDF',
      content: 'YQ==',
    });
    expect(parsed.fileName).toBe('.._bolletta_luce.pdf');
    expect(parsed.mimeType).toBe('application/pdf');
    expect(uploadSharedSpaceFileSchema.parse({ fileName: 'x', mimeType: '', content: 'YQ==' }).mimeType).toBe(
      'application/octet-stream'
    );
  });

  it('serves only previewable types as themselves', () => {
    expect(servedMimeType('image/png')).toBe('image/png');
    expect(servedMimeType('application/pdf')).toBe('application/pdf');
    expect(servedMimeType('text/html')).toBe('application/octet-stream');
    expect(servedMimeType('image/svg+xml')).toBe('application/octet-stream');
  });

  it('names the download with an ASCII fallback and the UTF-8 name', () => {
    expect(contentDisposition('Bolletta "gennaio" è.pdf')).toBe(
      `attachment; filename="Bolletta _gennaio_ e.pdf"; filename*=UTF-8''Bolletta%20%22gennaio%22%20%C3%A8.pdf`
    );
  });

  it('formats sizes in Italian', () => {
    expect(formatSharedSpaceBytes(830 * 1024)).toBe('830 KB');
    expect(formatSharedSpaceBytes(2.4 * MB)).toBe('2,4 MB');
    expect(formatSharedSpaceBytes(100 * MB)).toBe('100 MB');
  });
});
