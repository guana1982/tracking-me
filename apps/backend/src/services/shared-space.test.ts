import { describe, expect, it } from 'vitest';
import {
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
