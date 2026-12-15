// Build a Pages artifact only. No roster files are committed to Git.
import {readFile, mkdir, writeFile, appendFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
const origin = 'https://hislabustc.github.io/';
const url = 'https://meetlog-1on1-m27w.quaintbeetle8.chatgpt.site/api/his/v1';
const marker = '<!-- public-board -->';
const html = await readFile('index.html', 'utf8');
if (!html.includes(marker)) throw Error('Missing public board placeholder');
async function read(url) {
  const r = await fetch(url, {redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{Origin:origin.slice(0,-1), Accept:'application/json', 'Cache-Control':'no-cache'}});
  if (!r.ok) throw Error('HTTP '+r.status);
  try { return await r.json(); } catch { throw Error('Expected public JSON'); }
}
async function getBoard(){
  for(let attempt=0;;attempt++){
    try { return await read(url); }
    catch(e) { if(attempt===2) throw e; await delay(2000*(attempt+1)); }
  }
}
// Explicit allowlist. Even if a note is published on the live service it is
// excluded from the static fallback, as are IDs and owner-only information.
function publicBoard(source){
  if(source===null)return null;
  if(source?.v!==1 || !Number.isSafeInteger(source.time) || !Number.isInteger(source.interval))
    throw Error('Invalid public board');
  const students=source.students.map(([name,group,days,style,logs])=>{
    if(typeof name!=='string'||typeof group!=='string'||!(days===null||Number.isInteger(days))||!Number.isInteger(style))
      throw Error('Invalid row');
    return [name,group,days,style,logs.map(([date])=>{
      if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Invalid date');
      return [date];
    })];
  });
  return {v:1,time:source.time,notes:false,interval:source.interval,students};
}
const checkedAt=Date.now();
const {version,board}=await getBoard();
if(typeof version!=='string'||!/^[\da-zA-Z-]{1,128}$/.test(version)) throw Error('Missing revision');
const payload={checkedAt,version,board:publicBoard(board)};
if(process.env.GITHUB_EVENT_NAME==='schedule'){
  const current=await read(origin+'public.json?t='+checkedAt).catch(()=>null);
  if(current?.version===version && current.checkedAt<=checkedAt && checkedAt-current.checkedAt<4*3600000){
    console.log('No public update needed.');
    process.exit(0);
  }
}
const json=JSON.stringify(payload);
const inline='<script id="public-board" type="application/json">'+json.replaceAll('<','\\u003c')+'</script>';
await mkdir('site',{recursive:true});
await writeFile('site/index.html',html.replace(marker,()=>inline));
await writeFile('site/public.json',json);
await writeFile('site/robots.txt','User-agent: *\nDisallow: /\n');
if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,'publish=true\n');
console.log('Pages artifact ready. No notes included.');
