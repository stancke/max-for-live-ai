// Max 9. O device mestre deve estar na faixa de grupo.
inlets=1; outlets=2;
function ownTrack() {
 var path='this_device canonical_parent';
 for(var i=0;i<32;i++){var node=new LiveAPI(path);if(!node.id)throw Error('Faixa nao encontrada');if(node.type==='Track')return node;path=node.unquotedpath+' canonical_parent';}
 throw Error('Faixa nao encontrada');
}
function generate() {
 try {
  var track=ownTrack();
  if(Number(track.get('is_foldable'))!==1){outlet(0,'set','Coloque este device na faixa de grupo.');return;}
  outlet(1,Number(track.id));
  outlet(0,'set','Comando enviado ao grupo e subgrupos.');
 } catch(e){outlet(0,'set','Falha. Veja o Max Console.');post('[Gerador Master] '+e+'\n');}
}
