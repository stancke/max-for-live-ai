// Max 9: navega nos clipes de LIB e os copia para os decks do mesmo grupo.
inlets=1; outlets=typeof jsarguments!=='undefined'&&jsarguments[1]==='console'?4:typeof jsarguments!=='undefined'&&jsarguments[1]==='panel'?3:2;
var selected=0;
function display(s){outlet(0,'set',s);}
function status(s){outlet(1,'set',s);}
function ownTrack(){var path='this_device canonical_parent';for(var i=0;i<32;i++){var node=new LiveAPI(path);if(!node.id)throw Error('Faixa nao encontrada.');if(node.type==='Track')return node;path=node.unquotedpath+' canonical_parent';}throw Error('Faixa nao encontrada.');}
function nameOf(api){var value=api.get('name');return Array.isArray(value)?value.join(' '):String(value);}
function libraryGroup(){
 var track=ownTrack();if(nameOf(track).trim().toUpperCase()!=='LIB')throw Error('Coloque o device na faixa LIB.');
 var group=new LiveAPI(track.unquotedpath+' group_track');if(!group.id||Number(group.get('is_foldable'))!==1)throw Error('Coloque LIB dentro de um grupo.');
 return {track:track,group:group};
}
function state(){
 var context=libraryGroup(),track=context.track,group=context.group;
 var count=Number(track.getcount('clip_slots'));if(!Number.isInteger(count)||count<0)throw Error('Linhas indisponiveis.');
 if(!count){selected=0;return {count:0,track:track,group:group};}
 selected=Math.max(0,Math.min(selected,count-1));
 var slot=new LiveAPI(track.unquotedpath+' clip_slots '+selected),scene=new LiveAPI('live_set scenes '+selected);
 if(!slot.id||!scene.id)throw Error('Linha indisponivel.');
 var hasClip=Number(slot.get('has_clip'))===1,title='[vazio]';
 if(hasClip){var clip=new LiveAPI(slot.unquotedpath+' clip');if(!clip.id)throw Error('Clipe indisponivel.');title=nameOf(clip);}
 return {count:count,track:track,group:group,slot:slot,scene:scene,hasClip:hasClip,title:title};
}
function show(s){display(s.count?'Linha '+(selected+1)+' / '+s.count+' : '+s.title:'Nenhuma linha disponivel.');}
function highlight(s){if(!s.count)return;var view=new LiveAPI('live_set view');if(!view.id)throw Error('Visao do Live indisponivel.');view.set('selected_scene','id '+s.scene.id);view.set('highlighted_clip_slot','id '+s.slot.id);}
function fail(e){status(String(e.message||e));post('[Biblioteca LIB] '+e+'\n');}
function refresh(){try{var s=state();show(s);status(s.count?'Selecione uma musica para PLAY A ou B.':'Adicione cenas na Session View.');}catch(e){display('Biblioteca indisponivel.');fail(e);}}
function previous(){try{var s=state();if(s.count)selected=Math.max(0,selected-1);s=state();highlight(s);show(s);status(s.hasClip?'Musica selecionada.':'Linha vazia na LIB.');}catch(e){fail(e);}}
function next(){try{var s=state();if(s.count)selected=Math.min(s.count-1,selected+1);s=state();highlight(s);show(s);status(s.hasClip?'Musica selecionada.':'Linha vazia na LIB.');}catch(e){fail(e);}}
function deck(name,group){
 var song=new LiveAPI('live_set'),count=Number(song.getcount('tracks')),matches=[];
 if(!Number.isInteger(count)||count<0)throw Error('Faixas indisponiveis.');
 for(var i=0;i<count;i++){
  var track=new LiveAPI('live_set tracks '+i);if(!track.id||nameOf(track).trim().toUpperCase()!==name)continue;
  var parent=new LiveAPI(track.unquotedpath+' group_track');if(parent.id&&Number(parent.id)===Number(group.id))matches.push(track);
 }
 if(!matches.length)throw Error(name+' nao encontrado no grupo da LIB.');
 if(matches.length!==1)throw Error('Ha mais de um '+name+' no grupo.');
 if(Number(matches[0].get('has_audio_input'))!==1||Number(matches[0].get('is_foldable'))===1)throw Error(name+' deve ser uma faixa de audio.');
 return matches[0];
}
function playDeck(letter,stage){
 try{
  var s=state();show(s);if(!s.count||!s.hasClip){status('Linha vazia na LIB.');return;}
  var target=deck('CANAL '+letter,s.group),count=Number(target.getcount('clip_slots')),empty=null,index=-1;
  if(!Number.isInteger(count)||count<0)throw Error('Linhas do CANAL '+letter+' indisponiveis.');
  for(var i=0;i<count;i++){var candidate=new LiveAPI(target.unquotedpath+' clip_slots '+i);if(candidate.id&&Number(candidate.get('has_clip'))===0){empty=candidate;index=i;break;}}
  if(!empty){status('CANAL '+letter+' sem linha vazia.');return;}
  // duplicate_clip_to sobrescreve um slot ocupado; confirmar imediatamente antes da chamada.
  if(Number(empty.get('has_clip'))!==0)throw Error('O slot de destino deixou de estar vazio.');
  s.slot.call('duplicate_clip_to','id '+empty.id);
  if(Number(empty.get('has_clip'))!==1){status('Copia enviada; verifique o CANAL '+letter+'.');return;}
  if(outlets===4)outlet(2,'deckLoaded',letter,index);
  if(!stage)empty.call('fire');
  status('CANAL '+letter+' : linha '+(index+1)+(stage?' carregada.':' enviada para play.'));
 }catch(e){fail(e);}
}
function playA(){playDeck('A');}
function playB(){playDeck('B');}
function loadA(){playDeck('A',true);}
function loadB(){playDeck('B',true);}
function selectLine(index){
 try{
  if(!Number.isInteger(index)||index<0)return;
  selected=index;
  var s=state();highlight(s);show(s);
  status(s.hasClip?'Faixa selecionada.':'Linha vazia na LIB.');
 }catch(e){fail(e);}
}
function browse(){
 try{
  var context=libraryGroup(),track=context.track,rows=[];
  for(var index=0,count=Number(track.getcount('clip_slots'));index<count;index++){
   var slot=new LiveAPI(track.unquotedpath+' clip_slots '+index);
   if(!slot.id||Number(slot.get('has_clip'))!==1)continue;
   var clip=new LiveAPI(slot.unquotedpath+' clip');
   if(clip.id)rows.push({index:index,title:nameOf(clip)});
  }
  outlet(3,'collection',JSON.stringify({rows:rows,selected:selected}));
 }catch(e){
  outlet(3,'collection',JSON.stringify({rows:[],selected:-1}));
  fail(e);
 }
}
function mixerContext(){
 var groupId=0;
 try{groupId=Number(libraryGroup().group.id);}catch(e){}
 outlet(2,'mixerSync',groupId);
}
function transitionSelection(){
 try{
  var s=state();
  show(s);
  if(!s.hasClip)throw Error('Selecione uma faixa da biblioteca.');
  outlet(2,'generateSelected',Number(s.group.id),Number(s.slot.id));
 }catch(e){
  outlet(2,'selectionError',String(e.message||e));
 }
}
