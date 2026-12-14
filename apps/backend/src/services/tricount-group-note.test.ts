import { describe, expect, it } from 'vitest';
import { TRICOUNT_GROUP_NOTE_MAX_LENGTH, updateTricountGroupNoteSchema } from '@budget/shared';

describe('updateTricountGroupNoteSchema', () => {
  it('keeps free text, line breaks included, and trims the ends', () => {
    expect(updateTricountGroupNoteSchema.parse({ note: '  Viaggio in Sicilia\nIBAN per i rimborsi  ' })).toEqual({
      note: 'Viaggio in Sicilia\nIBAN per i rimborsi',
    });
  });

  it('turns blank text or null into null, which clears the note', () => {
    expect(updateTricountGroupNoteSchema.parse({ note: '   ' })).toEqual({ note: null });
    expect(updateTricountGroupNoteSchema.parse({ note: null })).toEqual({ note: null });
  });

  it('rejects a note over the length limit', () => {
    const tooLong = 'a'.repeat(TRICOUNT_GROUP_NOTE_MAX_LENGTH + 1);
    expect(updateTricountGroupNoteSchema.safeParse({ note: tooLong }).success).toBe(false);
    expect(updateTricountGroupNoteSchema.safeParse({ note: tooLong.slice(1) }).success).toBe(true);
  });

  it('rejects a body without the note field', () => {
    expect(updateTricountGroupNoteSchema.safeParse({}).success).toBe(false);
  });
});
