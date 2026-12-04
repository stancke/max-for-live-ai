// Max 9: sequenciador de notas sincronizado à posição global do Live.
inlets=1; outlets=1;
var sequence=null, lastBeat=null, active={}, song=null;
function midi(status, pitch, velocity) { outlet(0,status); outlet(0,pitch); outlet(0,velocity); }
function silence() { for (var p in active) if (active[p]) midi(128,Number(p),0); active={}; }
function stop() { silence(); sequence=null; lastBeat=null; }
function pattern(value) {
 stop();
 try { var data=JSON.parse(String(value)); if (!(data.length>0) || !Array.isArray(data.notes)) throw Error('Padrao invalido'); sequence=data; }
 catch(e) { post('[Interno] '+e+'\n'); }
}
function bang() {
 if (!sequence) return;
 try {
  if (!song || !song.id) song=new LiveAPI('live_set');
  if (!song.id) throw Error('Live Set indisponivel');
  if (!Number(song.get('is_playing'))) { silence(); lastBeat=null; return; }
  var now=Number(song.get('current_song_time'));
  if (!isFinite(now)) throw Error('Posicao indisponivel');
  if (lastBeat===null || now<lastBeat || now-lastBeat>1) {
   silence();
   // O primeiro poll chega depois da batida; recupera somente a janela recente.
   var tempo=Number(song.get('tempo'));
   if (!isFinite(tempo) || tempo<=0) tempo=120;
   lastBeat=now-Math.min(tempo*0.020/60,0.1)-0.000001;
  }
  var events=[], length=sequence.length;
  for (var i=0;i<sequence.notes.length;i++) {
   var n=sequence.notes[i];
   for (var k=Math.floor((lastBeat-n.start_time)/length);k<=Math.floor((now-n.start_time)/length);k++) {
    var at=k*length+n.start_time; if(at>lastBeat && at<=now) events.push({time:at,on:1,n:n});
   }
   var end=n.start_time+n.duration;
   for (var j=Math.floor((lastBeat-end)/length);j<=Math.floor((now-end)/length);j++) {
    var off=j*length+end; if(off>lastBeat && off<=now) events.push({time:off,on:0,n:n});
   }
  }
  events.sort(function(a,b){return a.time-b.time || a.on-b.on;});
  events.forEach(function(e){var pitch=e.n.pitch;if(e.on){if(active[pitch])midi(128,pitch,0);midi(144,pitch,e.n.velocity);active[pitch]=1;}else if(active[pitch]){midi(128,pitch,0);delete active[pitch];}});
  lastBeat=now;
 } catch(e) { silence();lastBeat=null;post('[Interno] '+e+'\n'); }
}
function notifydeleted() { silence(); }
