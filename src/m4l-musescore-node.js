'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),http=require('http'),crypto=require('crypto'),{execFile}=require('child_process');
function parseMidi(buf){
 let at=0;function need(n,end=buf.length){if(at+n>end)throw Error('Arquivo MIDI truncado.');}function str(n){need(n);const s=buf.toString('ascii',at,at+n);at+=n;return s;}function u16(){need(2);let n=buf.readUInt16BE(at);at+=2;return n;}function u32(){need(4);let n=buf.readUInt32BE(at);at+=4;return n;}function vlq(end){let n=0;for(let i=0;i<4;i++){need(1,end);let b=buf[at++];n=(n<<7)|(b&127);if(!(b&128))return n;}throw Error('MIDI invalido: delta excessivo.');}
 if(str(4)!=='MThd')throw Error('Arquivo MIDI invalido.');let header=u32();if(header<6)throw Error('Cabecalho MIDI invalido.');let fmt=u16(),tracks=u16(),division=u16();if(fmt>1||!division||(division&0x8000))throw Error('Formato MIDI nao suportado.');need(header-6);at+=header-6;
 let notes=[],endTick=0;
 for(let t=0;t<tracks;t++){
  if(str(4)!=='MTrk')throw Error('Faixa MIDI invalida.');let size=u32(),end=at+size;if(end>buf.length)throw Error('Faixa MIDI truncada.');let tick=0,running=0,active=new Map();
  while(at<end){tick+=vlq(end);endTick=Math.max(endTick,tick);need(1,end);let b=buf[at++],status;if(b<128){if(!running)throw Error('Running status invalido.');status=running;at--;}else{status=b;if(status<0xf0)running=status;else running=0;}
   if(status===0xff){need(1,end);at++;let len=vlq(end);need(len,end);at+=len;continue;}
   if(status===0xf0||status===0xf7){let len=vlq(end);need(len,end);at+=len;continue;}
   if(status>=0xf0)throw Error('Evento MIDI nao suportado.');
   let kind=status&0xf0,channel=status&15,bytes=(kind===0xc0||kind===0xd0)?1:2;need(bytes,end);let a=buf[at++],v=bytes===2?buf[at++]:0;if(a>127||v>127)throw Error('Dados MIDI invalidos.');
   let key=channel+':'+a;
   if(kind===0x90&&v>0){if(!active.has(key))active.set(key,[]);active.get(key).push({tick,velocity:v});}
   else if(kind===0x80||(kind===0x90&&v===0)){let queue=active.get(key);if(queue&&queue.length){let n=queue.shift();if(tick>n.tick)notes.push({pitch:a,start_time:n.tick/division,duration:(tick-n.tick)/division,velocity:n.velocity});}}
  }
  if([...active.values()].some(q=>q.length))throw Error('MIDI contem notas sem final.');at=end;
 }
 if(!notes.length)throw Error('Partitura sem notas MIDI validas.');notes.sort((a,b)=>a.start_time-b.start_time||a.pitch-b.pitch);return {notes,length:notes.reduce((end,n)=>Math.max(end,n.start_time+n.duration),endTick/division)};
}
function executable(){let candidates=[];if(process.env.MUSESCORE_PATH)candidates.push(process.env.MUSESCORE_PATH);if(process.platform==='win32'){for(const root of [process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean))for(const name of ['MuseScore 4','MuseScore Studio 4','MuseScore 3'])for(const exe of ['MuseScore4.exe','MuseScore3.exe','mscore.exe'])candidates.push(path.join(root,name,'bin',exe));}else if(process.platform==='darwin')candidates.push('/Applications/MuseScore 4.app/Contents/MacOS/mscore','/Applications/MuseScore Studio.app/Contents/MacOS/mscore');else candidates.push('/usr/bin/mscore','/usr/bin/musescore','/usr/bin/musescore4');return candidates.find(p=>fs.existsSync(p));}
function nativePath(p){if(process.platform==='win32')return p.replace(/^([A-Za-z]):\//,'$1:/');return p;}
let max;try{max=require('max-api');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;}
if(max){
 let busy=false, score='', candidate='', revision=0, beat=0, playing=0, server, viewerUrl='';
 const token=crypto.randomBytes(18).toString('hex');
 function startServer(){return new Promise((resolve,reject)=>{if(server){resolve();return;}server=http.createServer((req,res)=>{const prefix='/'+token+'/';if(!req.url.startsWith(prefix)){res.writeHead(404);res.end();return;}const name=req.url.slice(prefix.length).split('?')[0];let type='text/plain',data='';try{if(name==='score'){if(!score){res.writeHead(404);res.end();return;}type='application/xml';data=score;}else if(name==='state'){type='application/json';data=JSON.stringify({revision,beat,playing});}else if(name==='osmd.js'){type='application/javascript';data=fs.readFileSync(path.join(__dirname,'opensheetmusicdisplay.min.js'));}else if(name===''||name==='index.html'){type='text/html; charset=utf-8';data=fs.readFileSync(path.join(__dirname,'m4l-musescore-viewer.html'));}else{res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data);}catch(e){res.writeHead(500);res.end();}});server.once('error',reject);server.listen(0,'127.0.0.1',()=>{viewerUrl='http://127.0.0.1:'+server.address().port+'/'+token+'/';resolve();});});}
 function run(exe,args){return new Promise((resolve,reject)=>execFile(exe,args,{timeout:120000,windowsHide:true,maxBuffer:4*1024*1024},(err,stdout,stderr)=>err?reject(Error('Falha na conversao MuseScore: '+(stderr||err.message).slice(0,500))):resolve()));}
 max.addHandler('position',(pos,on)=>{beat=Number(pos)||0;playing=Number(on)?1:0;});
 max.addHandler('commit',()=>{if(candidate){score=candidate;candidate='';revision++;beat=0;playing=0;}});
 max.addHandler('view',async()=>{try{if(!score)throw Error('Importe uma partitura primeiro.');await startServer();await max.outlet('viewer',viewerUrl);}catch(e){await max.outlet('viewfail',String(e.message||e));}});
 max.addHandler('convert',async (...parts)=>{if(busy){max.post('[MuseScore MIDI] Conversao ja em andamento.');return;}busy=true;candidate='';await max.outlet('working');let dir;
  try {let input=nativePath(parts.join(' '));if(!fs.existsSync(input))throw Error('Arquivo nao encontrado.');let ext=path.extname(input).toLowerCase();let data;
   if(!['.mid','.midi','.mscz','.mscx','.musicxml','.xml','.mxl'].includes(ext))throw Error('Escolha MSCZ, MSCX, MusicXML ou MIDI.');
   let exe=executable();if(!exe)throw Error('MuseScore nao encontrado. Configure MUSESCORE_PATH.');dir=fs.mkdtempSync(path.join(os.tmpdir(),'m4l-musescore-'));
   if(ext==='.mid'||ext==='.midi')data=fs.readFileSync(input);else{let output=path.join(dir,'score.mid');await run(exe,['-o',output,input]);data=fs.readFileSync(output);}
   let xml=path.join(dir,'score.musicxml');await run(exe,['-o',xml,input]);candidate=fs.readFileSync(xml,'utf8');await startServer();
   let result=parseMidi(data);await max.outlet('start',result.length);for(const n of result.notes)await max.outlet('note',n.pitch,n.start_time,n.duration,n.velocity);await max.outlet('done');
  }catch(e){max.post('[MuseScore MIDI] '+String(e.stack||e));await max.outlet('fail',String(e.message||e));}finally{if(dir)try{fs.rmSync(dir,{recursive:true,force:true});}catch(e){max.post('Falha ao limpar temporarios: '+e);}busy=false;}
 });
}
module.exports={parseMidi,executable,nativePath};

