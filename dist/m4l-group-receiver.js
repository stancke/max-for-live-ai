// Max 9. Cada gerador aceita apenas mensagens de um grupo ancestral.
inlets=1; outlets=2;
function trackInGroup(groupId) {
 groupId=Number(groupId);
 if(!Number.isInteger(groupId)||groupId<=0)return null;
 let path='this_device canonical_parent', track=null;
 for(let i=0;i<32;i++){
  const node=new LiveAPI(path);
  if(!node.id)return null;
  if(node.type==='Track'){track=node;break;}
  path=node.unquotedpath+' canonical_parent';
 }
 let ancestor=track;
 for(let i=0;ancestor?.id&&i<32;i++){
  if(Number(ancestor.id)===groupId)return track;
  ancestor=new LiveAPI(ancestor.unquotedpath+' group_track');
 }
 return null;
}
function msg_int(groupId) {
 try {
  if(trackInGroup(groupId))outlet(0,'bang');
 } catch(e){post('[Gerador grupo] '+e+'\n');}
}

function scanGenerators(groupId,panelId,scanId) {
 try {
  const track=trackInGroup(groupId);
  if(!track)return;
  const device=new LiveAPI('this_device');
  if(!device.id||Number(device.get('is_active'))!==1)return;
  const parent=new LiveAPI(track.unquotedpath+' group_track');
  messnamed('m4l-generator-panel-v1','generatorFound',panelId,scanId,JSON.stringify({
   id:Number(device.id), track:Number(track.id), trackName:label(track),
   group:Number(parent.id)||Number(groupId), groupName:parent.id?label(parent):'',
   name:label(device)
  }));
 } catch(e){post('[Gerador grupo] '+e+'\n');}
}

function generateFor(groupId,deviceId) {
 try {
  const device=new LiveAPI('this_device');
  if(Number(device.id)!==Number(deviceId)||!trackInGroup(groupId)||Number(device.get('is_active'))!==1)return;
  outlet(1,'bang');
 } catch(e){post('[Gerador grupo] '+e+'\n');}
}

function label(api) {
 const name=api.get('name');
 return Array.isArray(name)?name.join(' '):String(name);
}
