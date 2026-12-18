// Max 9. Executa a transicao em beats do Live, sem editar clipes.
inlets=1;outlets=typeof jsarguments!=='undefined'&&jsarguments[1]==='panel'?4:2;
var lengths=[1,2,4,8,16,32],barsIndex=2,job=null;
var progressPercent=0;
var eqAliases={LOW:'Graves',GRAVES:'Graves',MID:'Medios',MEDIOS:'Medios',HIGH:'Agudos',HI:'Agudos',AGUDOS:'Agudos',FILTER:'Filtro',FILTRO:'Filtro','FILTRO DJ':'Filtro'};
var mixerBands=['Agudos','Medios','Graves'];
var mixerEqKeys=mixerBands.concat('Filtro');
function bars(v){barsIndex=Math.max(0,Math.min(lengths.length-1,Math.floor(Number(v)||0)));}
function status(s){outlet(0,'set',s);post('[Transicao Master] '+s+'\n');}
function send(){outlet.apply(null,[1].concat(Array.prototype.slice.call(arguments)));}
function transitionClock(running){if(outlets===4)outlet(3,running?1:0);}
function clearJob(){job=null;transitionClock(false);}
function reportProgress(percent){
 progressPercent=percent;
 if(outlets===4)outlet(0,'transitionMeter',percent,job?1:0);
}
function nameOf(o){var n=o.get('name');return Array.isArray(n)?n.join(' '):String(n);}
function deckCandidates(groupId){
 var song=new LiveAPI('live_set'),count=Number(song.getcount('tracks')),found={A:[],B:[]};
 for(var i=0;i<count;i++){
  var t=new LiveAPI('live_set tracks '+i);if(!t.id)continue;
  var n=nameOf(t).trim().toUpperCase();if(n!=='CANAL A'&&n!=='CANAL B')continue;
  if(groupId&&Number(new LiveAPI(t.unquotedpath+' group_track').id)!==groupId)continue;
  found[n.slice(-1)].push(t);
 }
 return found;
}
function findDecks(groupId){
 var found=deckCandidates(groupId);
 if(found.A.length!==1||found.B.length!==1)throw Error('Precisa de um unico CANAL A e CANAL B.');
 var a=found.A[0],b=found.B[0],ag=new LiveAPI(a.unquotedpath+' group_track'),bg=new LiveAPI(b.unquotedpath+' group_track');
 if(!ag.id||Number(ag.id)!==Number(bg.id))throw Error('CANAL A e CANAL B devem estar no mesmo grupo.');
 return [a,b];
}
function deckEffects(track){
 var count=Number(track.getcount('devices')),eqs=[],fx=[];
 for(var i=0;i<count;i++){var d=new LiveAPI(track.unquotedpath+' devices '+i);if(!d.id)continue;var n=nameOf(d).trim();if(n==='M4L DJ EQ Filter')eqs.push(d);if(n==='M4L Transicao Deck')fx.push(d);}
 return {eqs:eqs,fx:fx};
}
function eqParameters(eq,keys){
 var parameters={},count=Number(eq.getcount('parameters'));
 for(var index=0;index<count;index++){
  var api=new LiveAPI(eq.unquotedpath+' parameters '+index);
  if(!api.id)continue;
  var label=nameOf(api).trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
  var key=eqAliases[label];
  if(keys.indexOf(key)<0)continue;
  if(parameters[key])throw Error('Parâmetro '+key+' duplicado no EQ.');
  parameters[key]=api;
 }
 return parameters;
}
function toolsFor(t,usesEq){
 var devices=deckEffects(t),eqs=devices.eqs,fx=devices.fx;
 if(fx.length!==1||Number(fx[0].get('is_active'))!==1)throw Error('Instale e ative um M4L Transicao Deck em '+nameOf(t)+'.');
 if(!usesEq)return null;
 if(eqs.length!==1||Number(eqs[0].get('is_active'))!==1)throw Error('Instale e ative um M4L DJ EQ Filter em '+nameOf(t)+' para a transição criativa.');
 var apis=eqParameters(eqs[0],mixerBands),params={};
 for(var key of mixerBands){
  var api=apis[key],value=api?Number(api.get('value')):NaN;
  if(!Number.isFinite(value))throw Error('EQ incompleto em '+nameOf(t)+': falta '+key+'.');
  params[key]={api:api,value:value};
 }
 return params;
}
function lastSlot(t){var count=Number(t.getcount('clip_slots'));for(var i=count-1;i>=0;i--){var s=new LiveAPI(t.unquotedpath+' clip_slots '+i);if(s.id&&Number(s.get('has_clip'))===1)return s;}throw Error('Nao ha musica no canal de entrada.');}
function audioAt(track,index){
 var path=track.unquotedpath+' clip_slots '+index;
 var slot=new LiveAPI(path);
 if(!slot.id||Number(slot.get('has_clip'))!==1)return null;
 var clip=new LiveAPI(path+' clip');
 return clip.id&&Number(clip.get('is_audio_clip'))===1?{slot:slot,clip:clip,index:index}:null;
}
function panelGroup(){
 if(!mixerGroupId)throw Error('Abra o painel na LIB do grupo dos decks.');
 return mixerGroupId;
}
function transitionClips(request){
 var direction=request,clips=[],message='';
 try{
  var pair=findDecks(panelGroup());
  if(request==='auto'){
   var a=current(pair[0]),b=current(pair[1]);
   if(a===b)throw Error(a?'Pare o deck de entrada.':'Inicie a reprodução em um dos decks.');
   direction=a?'AB':'BA';
  }
  if(direction!=='AB'&&direction!=='BA')throw Error('Escolha a direção da transição.');
  var target=pair[direction==='AB'?1:0];
  for(var index=0,count=Number(target.getcount('clip_slots'));index<count;index++){
   var entry=audioAt(target,index);
   if(entry)clips.push({index:index,id:Number(entry.clip.id),title:nameOf(entry.clip)});
  }
  if(!clips.length)message='Carregue um clipe de áudio no deck '+direction[1]+'.';
 }catch(e){message=String(e.message||e);}
 outlet(0,'transitionClips',JSON.stringify({request:request,direction:direction,clips:clips,message:message}));
 reportProgress(progressPercent);
}
function current(t){return Number(t.get('playing_slot_index'))>=0;}
function setEq(params,values){for(var key of ['Graves','Medios','Agudos'])params[key].api.set('value',Math.max(-70,Math.min(6,values[key])));}
function original(p){return {Graves:p.Graves.value,Medios:p.Medios.value,Agudos:p.Agudos.value};}
function restore(){
 if(!job)return;
 if(job.style==='criativa'){
  try{setEq(job.inEQ,original(job.inEQ));setEq(job.outEQ,original(job.outEQ));}
  catch(e){post('[Transicao] falha ao restaurar EQ: '+e+'\n');}
 }
 send('reset',Number(job.inTrack.id));send('reset',Number(job.outTrack.id));
}
function startTransition(direction,index,clipId,barsChoice,style){
 if((direction!=='AB'&&direction!=='BA')||!Number.isInteger(index)||index<0||!(clipId>0)){
  status('Escolha um clipe no deck de entrada.');
  return;
 }
 try{generate(panelGroup(),{index:index,id:clipId},direction,barsChoice,style);}
 catch(e){status(String(e.message||e));}
}
function transitionProgress(style,p){
 if(style==='brusca')return Math.max(0,Math.min(1,(p-0.45)/0.1));
 if(style==='suave')return p*p*(3-2*p);
 return p;
}
function generate(groupId,selection,direction,barsChoice,style){
 if(job){status('Transicao em andamento.');return;}
 try{
  var song=new LiveAPI('live_set'),pair=findDecks(groupId),a=current(pair[0]),b=current(pair[1]);
  if(direction!==undefined&&direction!=='AB'&&direction!=='BA')throw Error('Escolha A → B ou B → A.');
  if(style===undefined)style='criativa';
  if(!['brusca','suave','criativa'].includes(style))throw Error('Escolha um estilo de transição.');
  var duration=lengths[barsChoice===undefined?barsIndex:barsChoice];
  if(!Number.isFinite(duration))throw Error('Escolha a quantidade de compassos.');
  if(a&&b)throw Error('Os dois canais estão tocando. Pare o deck de entrada antes de iniciar a transição.');
  if(direction==='AB'&&!a)throw Error('Inicie a reprodução no deck A para a transição A → B.');
  if(direction==='BA'&&!b)throw Error('Inicie a reprodução no deck B para a transição B → A.');
  if(!a&&!b)throw Error('Nenhum dos canais está tocando.');
  var outTrack=a?pair[0]:pair[1],inTrack=a?pair[1]:pair[0];
  var outEQ=toolsFor(outTrack,style==='criativa'),inEQ=toolsFor(inTrack,style==='criativa');
  var numerator=Number(song.get('signature_numerator')),denominator=Number(song.get('signature_denominator'));
  if(!(numerator>0&&denominator>0))throw Error('Compasso do Live indisponivel.');
  if(selection&&Number(inTrack.get('fired_slot_index'))>=0)throw Error('Já há um clipe agendado no canal de entrada.');
  var incoming={slot:null,index:null};
  if(selection){
   if(selection.index<Number(inTrack.getcount('clip_slots')))incoming=audioAt(inTrack,selection.index);
   if(!incoming?.clip||Number(incoming.clip.id)!==selection.id)throw Error('O clipe mudou no deck de entrada. Atualize a lista.');
  }else incoming.slot=lastSlot(inTrack);
  job={song:song,inTrack:inTrack,outTrack:outTrack,inEQ:inEQ,outEQ:outEQ,inIndex:incoming.index,length:duration*numerator*4/denominator,style:style,phase:'waiting',deadline:Date.now()+30000,lastBeat:null,elapsed:0};
  reportProgress(0);
  applyTransition(0);
  incoming.slot.call('fire');transitionClock(true);status('Aguardando o início do canal de entrada...');
 }catch(e){if(job){restore();clearJob();reportProgress(0);}status(String(e.message||e));}
}
function applyTransition(progress){
 var p=transitionProgress(job.style,progress),creative=job.style==='criativa';
 if(creative){
  var incoming=original(job.inEQ),outgoing=original(job.outEQ);
  setEq(job.inEQ,{Graves:-70+(incoming.Graves+70)*p,Medios:incoming.Medios-12*(1-p),Agudos:incoming.Agudos});
  setEq(job.outEQ,{Graves:outgoing.Graves+(-70-outgoing.Graves)*p,Medios:outgoing.Medios-9*p,Agudos:outgoing.Agudos-4*p});
 }
 send('transition',Number(job.inTrack.id),'in',p,creative?1:0);
 send('transition',Number(job.outTrack.id),'out',p,creative?1:0);
}
function bang(){
 if(!job)return;
 try{
  if(job.phase==='finishing'){if(Date.now()<job.finishAt)return;job.outTrack.call('stop_all_clips',0);restore();clearJob();reportProgress(100);status('Transição concluída.');return;}
  if(job.phase==='waiting'){
   var playingIndex=Number(job.inTrack.get('playing_slot_index'));
   if(playingIndex<0){if(Date.now()>job.deadline){restore();clearJob();reportProgress(0);status('Entrada nao iniciou; parametros restaurados.');}return;}
   if(job.inIndex!==null&&playingIndex!==job.inIndex)throw Error('Outro clipe iniciou no canal de entrada.');
   job.phase='running';job.lastBeat=Number(job.song.get('current_song_time'));if(!isFinite(job.lastBeat))throw Error('Posicao do Live indisponivel.');status('Transicao iniciada.');return;
  }
  if(Number(job.song.get('is_playing'))!==1)return;
  var now=Number(job.song.get('current_song_time'));if(!isFinite(now))throw Error('Posicao do Live indisponivel.');
  var delta=now-job.lastBeat;
  if(delta<0){var looping=Number(job.song.get('loop'))===1,start=Number(job.song.get('loop_start')),length=Number(job.song.get('loop_length'));if(looping&&job.lastBeat>=start&&now>=start&&job.lastBeat<=start+length&&now<=start+length)delta=(start+length-job.lastBeat)+(now-start);else throw Error('Posicao mudou: transicao cancelada.');}
  if(delta>2)throw Error('Salto no transporte: transicao cancelada.');
  job.lastBeat=now;job.elapsed+=delta;var p=Math.max(0,Math.min(1,job.elapsed/job.length));
  applyTransition(p);
  var percent=Math.floor(p*100);
  if(percent!==progressPercent)reportProgress(percent);
  if(p>=1){job.phase='finishing';job.finishAt=Date.now()+100;}
 }catch(e){restore();clearJob();reportProgress(0);status(String(e.message||e));}
}

var mixerKeys=mixerEqKeys.concat('Volume');
var mixerGroupId=0;
var mixerTargets={};
var mixerFeedback={A:{},B:{}};

function mixerMessage(deck,key,message,value){
 var cacheKey=key+' '+message,cache=mixerFeedback[deck];
 if(cache[cacheKey]===value)return;
 cache[cacheKey]=value;
 outlet(2,deck,key,message,value);
}

function transitionOwnsEq(track,key){
 return job&&job.style==='criativa'&&mixerBands.indexOf(key)>=0&&
  (Number(track.id)===Number(job.inTrack.id)||Number(track.id)===Number(job.outTrack.id));
}

function mixerReadout(key,api,value){
 if(key==='Volume'){
  var text=api.call('str_for_value',value);
  return Array.isArray(text)?text.join(' '):String(text);
 }
 if(key==='Filtro'){
  if(value===0)return 'Neutro';
  return (value<0?'LPF ':'HPF ')+Math.round(Math.abs(value)*100)+'%';
 }
 return value<=-69.9?'Kill':(value>0?'+':'')+value.toFixed(1)+' dB';
}

function mixerControl(deck,target,key,canWrite){
 var api=target.params[key];
 var range=target.ranges[key];
 if(api&&!range)range=target.ranges[key]={min:Number(api.get('min')),max:Number(api.get('max'))};
 var min=range?range.min:NaN,max=range?range.max:NaN;
 var value=api&&api.id?Number(api.get('value')):NaN;
 var available=Number.isFinite(value)&&Number.isFinite(min)&&Number.isFinite(max)&&max>min&&
  (key==='Volume'||(min<0&&max>0));
 var enabled=available&&canWrite&&Number(api.get('is_enabled'))===1&&!transitionOwnsEq(target.track,key);
 if(available){
  var knob=key==='Volume'?(value-min)/(max-min):value/(value<0?-min:max);
  mixerMessage(deck,key,'set',knob);
  // Formatting via Live is only needed when the displayed volume changes.
  if(mixerFeedback[deck][key+' readout value']!==value){
   mixerMessage(deck,key+'Text','set',mixerReadout(key,api,value));
   mixerFeedback[deck][key+' readout value']=value;
  }
 }else{
  delete mixerFeedback[deck][key+' readout value'];
  mixerMessage(deck,key+'Text','set','—');
 }
 mixerMessage(deck,key,'active',enabled?1:0);
 return enabled?{api:api,min:min,max:max}:null;
}

function mixerTarget(tracks){
 var target={track:null,eq:null,params:{},ranges:{},controls:{},status:'Canal não encontrado'};
 if(tracks.length>1){target.status='Nome de canal duplicado';return target;}
 if(!tracks.length)return target;
 var track=tracks[0];
 if(Number(track.get('has_audio_input'))!==1||Number(track.get('is_foldable'))===1){
  target.status='Use uma faixa de áudio';
  return target;
 }
 target.track=track;
 var volume=new LiveAPI(track.unquotedpath+' mixer_device volume');
 if(volume.id)target.params.Volume=volume;
 var eqs=deckEffects(track).eqs;
 if(eqs.length!==1){
  target.status=eqs.length?'DJ EQ Filter duplicado':'Instale o DJ EQ Filter';
  return target;
 }
 if(Number(eqs[0].get('is_active'))!==1){target.status='Ative o DJ EQ Filter';return target;}
 var eq=eqs[0],params=eqParameters(eq,mixerEqKeys);
 target.eq=eq;
 Object.assign(target.params,params);
 target.status=mixerEqKeys.every(function(key){return params[key];})?'Conectado':'Parâmetros de EQ incompletos';
 return target;
}

function mixerSync(groupId){
 mixerGroupId=Number(groupId)||0;
 var found={A:[],B:[]};
 if(mixerGroupId){
  try{found=deckCandidates(mixerGroupId);}catch(e){mixerGroupId=0;}
 }
 for(var deck of ['A','B']){
  try{
   mixerTargets[deck]=mixerTarget(found[deck]);
  }catch(e){
   mixerTargets[deck]={track:null,params:{},ranges:{},controls:{},status:'Canal indisponível'};
  }
 }
 mixerPoll();
}

function mixerPoll(){
 for(var deck of ['A','B']){
  var target=mixerTargets[deck];
  if(!target)continue;
  var enabledEq=target.eq&&target.eq.id&&Number(target.eq.get('is_active'))===1;
  for(var key of mixerKeys){
   try{
    target.controls[key]=mixerControl(deck,target,key,key==='Volume'||enabledEq);
   }catch(e){
    target.controls[key]=null;
    mixerMessage(deck,key,'active',0);
   }
  }
  var status=mixerGroupId?target.status:'Use o painel na LIB do grupo';
  if(target.track&&target.status==='Conectado'){
   if(!enabledEq)status='Ative o DJ EQ Filter';
   else if(transitionOwnsEq(target.track,'Graves'))status='EQ em transição';
  }
  mixerMessage(deck,'status','set',status);
 }
}

function mixerSet(deck,key,position){
 if((deck!=='A'&&deck!=='B')||mixerKeys.indexOf(key)<0)return;
 // Read the real value on the next poll even if Live declines this write.
 delete mixerFeedback[deck][key+' set'];
 var target=mixerTargets[deck],control=target&&target.controls[key];
 if(!control||!Number.isFinite(position)||transitionOwnsEq(target.track,key))return;
 try{
  var track=target.track,api=control.api;
  if(!track.id||nameOf(track).trim().toUpperCase()!=='CANAL '+deck||
   Number(new LiveAPI(track.unquotedpath+' group_track').id)!==mixerGroupId)return;
  if(key!=='Volume'){
   var eq=target.eq;
   if(!eq.id||Number(eq.get('is_active'))!==1||
    nameOf(eq).trim()!=='M4L DJ EQ Filter'||
    Number(new LiveAPI(eq.unquotedpath+' canonical_parent').id)!==Number(track.id))return;
  }
  if(!api.id||Number(api.get('is_enabled'))!==1)return;
  var knob=Math.max(key==='Volume'?0:-1,Math.min(1,position));
  if(key==='Filtro'&&Math.abs(knob)<0.025)knob=0;
  var value=key==='Volume'?control.min+knob*(control.max-control.min):knob*(knob<0?-control.min:control.max);
  api.set('value',value);
 }catch(e){mixerMessage(deck,'status','set','Falha no controle do canal');}
}

function mixerClose(){
 mixerTargets={};
 mixerGroupId=0;
 mixerFeedback={A:{},B:{}};
}
