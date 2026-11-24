const MAX_TEXT = 100_000;
export class DocumentImportError extends Error {}
interface PdfText {str:string;transform:number[];width:number;height:number;hasEOL:boolean}
export function joinPdfTextItems(items: readonly PdfText[]): string {
 const lines:string[]=[];
 let line='', previousY:number|undefined, previousEnd:number|undefined;
 for(const item of items){
  const x=item.transform[4]??0, y=item.transform[5]??0;
  if(previousY!==undefined&&Math.abs(y-previousY)>Math.max(3,Math.abs(item.height)*0.4)&&line){lines.push(line);line='';previousEnd=undefined;}
  const gap=previousEnd===undefined?0:x-previousEnd;
  if(item.str)line+=(line&&gap>Math.max(1,Math.abs(item.height)*0.15)&&! /\s$/.test(line)&&!/^\s/.test(item.str)?' ':'')+item.str;
  previousY=y;previousEnd=x+item.width;
  if(item.hasEOL&&line){lines.push(line);line='';previousY=undefined;previousEnd=undefined;}
 }
 if(line)lines.push(line);
 return lines.join('\n');
}
export async function extractPdfText(bytes: Uint8Array, workerSrc: string, assetsBase?: string): Promise<string> {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = workerSrc;
  const task = pdf.getDocument({data:bytes,useWorkerFetch:false,disableAutoFetch:true,disableStream:true,stopAtErrors:true,disableFontFace:true,standardFontDataUrl:assetsBase?new URL('standard_fonts/',assetsBase).href:undefined,cMapUrl:assetsBase?new URL('cmaps/',assetsBase).href:undefined,cMapPacked:true});
  try {
    const document = await task.promise;
    if(document.numPages > 150)throw new DocumentImportError('Use a PDF with 150 pages or fewer.');
    const pages:string[]=[];
    let length=0;
    for(let i=1;i<=document.numPages;i++){
      const page=await document.getPage(i);
      const content=await page.getTextContent();
      const text=joinPdfTextItems(content.items.filter(item=>'str' in item));length+=text.length;
      if(length>MAX_TEXT)throw new DocumentImportError('Extract fewer than 100,000 characters for one review.');
      pages.push(text);page.cleanup();
    }
    const text=pages.join('\n\f\n').trim();
    if(text.length<8)throw new DocumentImportError('This PDF has no readable text layer. Run OCR locally, then import the extracted text.');
    return text;
  } catch(error){
    if(error instanceof DocumentImportError)throw error;
    throw new DocumentImportError('This PDF could not be read locally. Use an unlocked text-based PDF, or paste its text.');
  } finally {await task.destroy();}
}
export async function importDocument(file:File):Promise<string>{
  if(file.size>8_000_000)throw new DocumentImportError('Use a document smaller than 8 MB.');
  if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
    return extractPdfText(new Uint8Array(await file.arrayBuffer()),new URL('./pdf.worker.min.mjs',document.baseURI).href,new URL('./',document.baseURI).href);
  }
  if(!/\.(txt|md|markdown)$/i.test(file.name))throw new DocumentImportError('Choose a PDF, TXT, or Markdown document.');
  const text=await file.text();
  if(text.length>MAX_TEXT)throw new DocumentImportError('Use fewer than 100,000 characters for one review.');
  if(!text.trim())throw new DocumentImportError('This document is empty.');
  return text;
}
