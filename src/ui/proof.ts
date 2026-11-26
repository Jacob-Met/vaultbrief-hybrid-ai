// Render untrusted document/model text as text nodes, never HTML.
export function highlighted(payload:string){
 const pre=document.createElement('pre');for(const m of payload.matchAll(/"(?:\\.|[^"\\])*"(?=\s*:)|\[[A-Z][A-Z0-9_]+\]|[{}:,\[\]]|[^"{}:,\[\]]+|./gs)){const s=document.createElement('span');s.textContent=m[0];s.className=m[0].startsWith('"')?'json-key':/^\[[A-Z]/.test(m[0])?'json-token':'json-value';pre.append(s)}return pre;
}
export function wordDiff(a:string,b:string){
 const src=a.match(/\s+|[^\s]+/g)||[],dst=b.match(/\s+|[^\s]+/g)||[];const width=dst.length+1,table=new Uint16Array((src.length+1)*width);for(let i=src.length-1;i>=0;i--)for(let j=dst.length-1;j>=0;j--)table[i*width+j]=src[i]===dst[j]?1+table[(i+1)*width+j+1]!:Math.max(table[(i+1)*width+j]!,table[i*width+j+1]!);const left=document.createElement('p'),right=document.createElement('p');let i=0,j=0;while(i<src.length||j<dst.length){if(i<src.length&&j<dst.length&&src[i]===dst[j]){left.append(src[i++]!);right.append(dst[j++]!)}else if(i<src.length&&(j===dst.length||table[(i+1)*width+j]!>=table[i*width+j+1]!)){const d=document.createElement('del');d.textContent=src[i++]!;left.append(d)}else{const d=document.createElement('ins');d.textContent=dst[j++]!;right.append(d)}}return {left,right};
}
