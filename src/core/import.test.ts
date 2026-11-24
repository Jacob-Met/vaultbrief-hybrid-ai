import {pathToFileURL} from 'node:url';
import { test, expect } from 'bun:test';
import { joinPdfTextItems, importDocument } from './import';
import { shieldDocument } from '../privacy';
const item=(str:string,x:number,width:number,y=100,hasEOL=false)=>({str,transform:[1,0,0,1,x,y],width,height:12,hasEOL});
test('PDF glyph-run adjacency preserves identifiers while geometric spaces separate words',()=>{
 const text=joinPdfTextItems([item('Email:',0,32),item('mi',40,10),item('ra',50,10),item('@',60,6),item('example.test',66,72),item('Fee',0,18,80),item('terms',24,32,80)]);
 expect(text).toBe('Email: mira@example.test\nFee terms');
 expect(shieldDocument(text).masked).not.toContain('mira@example.test');
});
test('PDF explicit line endings and already-spaced runs retain sensible prose',()=>{
 expect(joinPdfTextItems([item('First ',0,20),item('line',20,20,100,true),item('Second',0,40,80)])).toBe('First line\nSecond');
});
test('text import enforces an empty and size limit locally',async()=>{
 await expect(importDocument(new File(['   '],'empty.txt'))).rejects.toThrow('empty');
 await expect(importDocument(new File(['x'.repeat(100001)],'large.md'))).rejects.toThrow('100,000');
 expect(await importDocument(new File(['local test'],'sample.txt'))).toBe('local test');
});

// Real two-page PDF. Font changes force separate text runs without changing
// the monospaced glyph advance. Object offsets and stream lengths are ASCII bytes.
function smallPdf(first: string, second: string): Uint8Array {
 const stream = (body:string) => '<< /Length '+body.length+' >>\nstream\n'+body+'\nendstream';
 const page = (content:number) => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents '+content+' 0 R >>';
 const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',page(7),page(8),
  '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>','<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>',
  stream(first),stream(second)
 ];
 let bytes='%PDF-1.4\n';
 const offsets:number[]=[];
 for(const [index,object] of objects.entries()){offsets.push(bytes.length);bytes+=(index+1)+' 0 obj\n'+object+'\nendobj\n';}
 const xref=bytes.length;
 bytes+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return new TextEncoder().encode(bytes);
}
test('real PDF.js extraction preserves split-font identifiers and page boundaries before shielding',async()=>{
 const {extractPdfText}=await import('./import');
 const {prepareVerifiedEnvelope,readVerifiedEnvelope}=await import('../privacy');
 const worker=import.meta.resolve('pdfjs-dist/build/pdf.worker.min.mjs');
 const first='BT /F1 12 Tf 48 720 Td (Contact: mi) Tj /F2 12 Tf (ra@) Tj /F1 12 Tf (example.com) Tj 0 -20 Td (The agreement automatically renews.) Tj ET';
 const second='BT /F1 12 Tf 48 720 Td (The fee is $) Tj /F2 12 Tf (125) Tj /F1 12 Tf (.50.) Tj ET';
 const text=await extractPdfText(smallPdf(first,second),worker,new URL('../',worker.startsWith('file:')?worker:pathToFileURL(worker).href).href);
 expect(text).toBe('Contact: mira@example.com\nThe agreement automatically renews.\n\f\nThe fee is $125.50.');
 const shield=shieldDocument(text);
 expect(shield.entities.some(entity=>entity.kind==='email' && entity.value==='mira@example.com')).toBe(true);
 expect(shield.entities.some(entity=>entity.kind==='amount' && entity.value==='$125.50')).toBe(true);
 const payload=readVerifiedEnvelope(prepareVerifiedEnvelope(shield,'custom'));
 expect(payload).not.toContain('mira@example.com');
 expect(payload).not.toContain('$125.50');
 expect(JSON.parse(payload).document).toContain('\n\f\n');
});
