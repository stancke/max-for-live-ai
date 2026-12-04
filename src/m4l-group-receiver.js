// Max 9. Cada gerador aceita apenas mensagens de um grupo ancestral.
inlets=1; outlets=1;
function msg_int(groupId) {
 try {
  groupId=Number(groupId);if(!Number.isInteger(groupId)||groupId<=0)return;
  var path='this_device canonical_parent', track=null;
  for(var i=0;i<32;i++){var node=new LiveAPI(path);if(!node.id)return;if(node.type==='Track'){track=node;break;}path=node.unquotedpath+' canonical_parent';}
  if(!track)return;
  for(var depth=0;depth<32;depth++){
   if(Number(track.id)===groupId){outlet(0,'bang');return;}
   var parent=new LiveAPI(track.unquotedpath+' group_track');
   if(!parent.id)return;track=parent;
  }
 } catch(e){post('[Gerador grupo] '+e+'\n');}
}
