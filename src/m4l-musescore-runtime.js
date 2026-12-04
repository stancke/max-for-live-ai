// Max 9 v8: all Live API calls occur on Max's low-priority thread.
inlets=1; outlets=3;
var targetId=0, notes=[], total=0, ready=false, busy=false, clipId=0;
function status(s){outlet(0,'set',s);post('[MuseScore MIDI] '+s+'\n');}
function begin(){
 if(busy){status('Conversao ja em andamento.');return;}
 targetId=0;ready=false;notes=[];
 try {var view=new LiveAPI('live_set view');var selected=view.get('selected_track');var id=Number(Array.isArray(selected)?selected[1]:0);var track=new LiveAPI('id '+id);
  if(!track.id||Number(track.get('has_midi_input'))!==1)throw Error('Selecione uma faixa MIDI.');
  targetId=id;status('Faixa selecionada. Escolha a partitura.');
 }catch(e){status(String(e.message||e));}
}
function viewfail(){status(arrayfromargs(arguments).join(' '));}
function viewer(url){outlet(2,'read',url);}
function tick(){if(!clipId)return;try{var c=new LiveAPI('id '+clipId);if(!c.id){clipId=0;outlet(1,'position',0,0);return;}var on=Number(c.get('is_playing'))?1:0;var pos=on?Number(c.get('playing_position')):0;outlet(1,'position',isFinite(pos)?pos:0,on);}catch(e){clipId=0;outlet(1,'position',0,0);post('[MuseScore MIDI] Sincronizacao: '+e+'\n');}}
function working(){busy=true;status('Convertendo partitura...');}
function start(length){notes=[];total=Number(length);ready=targetId>0; if(ready)status('Convertendo partitura...');}
function note(pitch,startTime,duration,velocity){if(!ready)return;notes.push({pitch:Number(pitch),start_time:Number(startTime),duration:Number(duration),velocity:Number(velocity)});}
function fail(){busy=false;ready=false;status(arrayfromargs(arguments).join(' '));}
function done(){
 busy=false;
 if(!ready){status('Selecione uma faixa MIDI e tente novamente.');return;}ready=false;var slot=null,created=false,index=-1;
 try {if(!notes.length||!isFinite(total)||total<=0)throw Error('Partitura sem notas MIDI validas.');
  var track=new LiveAPI('id '+targetId);if(!track.id||track.type!=='Track'||Number(track.get('has_midi_input'))!==1)throw Error('Faixa MIDI original indisponivel.');
  var count=Number(track.getcount('clip_slots'));for(var i=0;i<count;i++){var candidate=new LiveAPI(track.unquotedpath+' clip_slots '+i);if(candidate.id&&Number(candidate.get('has_clip'))===0){slot=candidate;index=i;break;}}
  if(!slot)throw Error('Nenhum slot vazio na faixa selecionada.');
  slot.call('create_clip',Math.max(0.25,total));created=true;
  var clip=new LiveAPI(slot.unquotedpath+' clip');if(!clip.id)throw Error('Clipe criado, mas nao encontrado.');
  clip.call('add_new_notes',{notes:notes});clip.set('name','MuseScore MIDI');clipId=Number(clip.id);outlet(1,'commit');status('Clipe criado no slot '+(index+1)+' com '+notes.length+' notas.');
 }catch(e){status((created?'Possivel clipe parcial no slot '+(index+1)+'. ':'')+String(e.message||e));}
}
