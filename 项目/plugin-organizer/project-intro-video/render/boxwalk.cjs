
const fs=require('fs');
const b=fs.readFileSync(process.argv[2]);
let o=0, out=[];
while(o+8<=b.length){
  let sz=b.readUInt32BE(o); const t=b.toString('ascii',o+4,o+8);
  if(sz===1){ sz=Number(b.readBigUInt64BE(o+8)); }
  out.push(t+'@'+o+' sz='+sz);
  if(sz<8||o+sz>b.length){ out.push('BROKEN_AT@'+o); break; }
  o+=sz;
}
console.log(out.join('\n'));
console.log('fileSize', b.length, 'parsedEnd', o);

