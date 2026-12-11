import { describe, expect, it } from 'vitest';
import { extractReceiptTotal } from '@budget/shared';
import { decodeReceipt, matchesImageType } from './tricount-receipt.service.js';

describe('extractReceiptTotal', () => {
  it('reads TOTALE COMPLESSIVO and ignores VAT, cash and change', () => {
    const text = `ESSELUNGA SPA
      LATTE PS 1L          1,29
      PANE                 2,10
      SUBTOTALE            3,39
      TOTALE COMPLESSIVO  23,40
      DI CUI IVA           2,13
      PAGAMENTO CONTANTE  50,00
      RESTO               26,60`;
    expect(extractReceiptTotal(text)).toEqual({ amount: 23.4, source: 'total' });
  });

  it('survives common OCR misreads of the keyword and of the decimal mark', () => {
    expect(extractReceiptTotal('T0TALE EURO 12.5O\nT0TALE EURO 12.50')).toEqual({ amount: 12.5, source: 'total' });
    expect(extractReceiptTotal('TOTAIE 1.234,56')).toEqual({ amount: 1234.56, source: 'total' });
    expect(extractReceiptTotal('Totale 7 ,90')).toEqual({ amount: 7.9, source: 'total' });
  });

  it('takes the amount from the next line when the total is printed below its label', () => {
    expect(extractReceiptTotal('TOTALE EURO\n18,75\nIVA 10% 1,70')).toEqual({ amount: 18.75, source: 'total' });
  });

  it('falls back to the payment line, then to the largest amount', () => {
    expect(extractReceiptTotal('PIZZA 8,00\nBIRRA 5,00\nPAGAMENTO ELETTRONICO 13,00')).toEqual({
      amount: 13,
      source: 'total',
    });
    expect(extractReceiptTotal('PIZZA 8,00\nBIRRA 5,00\n13,00\nCONTANTI 20,00')).toEqual({
      amount: 13,
      source: 'largest',
    });
  });

  it('reads English receipts and returns null when there is no amount', () => {
    expect(extractReceiptTotal('Subtotal 10.00\nTax 0.80\nTOTAL 10.80')).toEqual({ amount: 10.8, source: 'total' });
    expect(extractReceiptTotal('Grazie e arrivederci')).toBeNull();
  });
});

describe('receipt upload checks', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

  it('matches the bytes to the declared image type', () => {
    expect(matchesImageType(jpeg, 'image/jpeg')).toBe(true);
    expect(matchesImageType(png, 'image/png')).toBe(true);
    expect(matchesImageType(png, 'image/jpeg')).toBe(false);
    expect(matchesImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 '), 'image/webp')).toBe(true);
  });

  it('refuses something that is not the image it claims to be', () => {
    expect(decodeReceipt({ mimeType: 'image/jpeg', content: jpeg.toString('base64') }).byteLength).toBe(6);
    expect(() => decodeReceipt({ mimeType: 'image/jpeg', content: Buffer.from('<svg/>').toString('base64') })).toThrow(
      'Il file non è una foto valida'
    );
    expect(() => decodeReceipt({ mimeType: 'image/png', content: 'not base64!' })).toThrow();
  });
});
