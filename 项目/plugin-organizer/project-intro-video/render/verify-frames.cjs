
const fs=require('fs'),path=require('path');
const dir='/home/lancetfish/Documents/deepseek-harness/default-workspace/plugin-organizer/project-intro-video/render/frames';
const files=fs.readdirSync(dir).filter(f=>f.endsWith('.png'));
let bad=[],zero=[],dimBad=[],exist=new Set();
let min=Infinity,max=-Infinity,minSz=Infinity,maxSz=0,total=0;
for(const f of files){
  const m=/^f(\d{5})\.png$/.exec(f); if(!m){bad.push(f);continue;}
  const i=+m[1]; exist.add(i);
  const fp=path.join(dir,f); const st=fs.statSync(fp);
  if(st.size===0){zero.push(f);continue;}
  const fd=fs.openSync(fp,'r'); const b=Buffer.alloc(24); fs.readSync(fd,b,0,24,0); fs.closeSync(fd);
  if(b.readUInt32BE(0)!==0x89504e47) bad.push(f);
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20);
  if(w!==1920||h!==1080) dimBad.push(f+' '+w+'x'+h);
  if(i<min)min=i; if(i>max)max=i;
  if(st.size<minSz)minSz=st.size; if(st.size>maxSz)maxSz=st.size; total+=st.size;
}
const missing=[]; for(let i=0;i<4353;i++) if(!exist.has(i)) missing.push(i);
console.log(JSON.stringify({files:files.length,unique:exist.size,badName:bad.length,zero:zero.length,dimBad:dimBad.length,missingCount:missing.length,missingHead:missing.slice(0,10),range:[min,max],minBytes:minSz,maxBytes:maxSz,totalGB:+(total/1e9).toFixed(2)},null,1));
if(missing.length){const rs=[];let s=missing[0],p=missing[0];for(const m of missing.slice(1)){if(m!==p+1){rs.push(s+'-'+p);s=m}p=m}rs.push(s+'-'+p);console.log('gap ranges:',rs.join(','));}
