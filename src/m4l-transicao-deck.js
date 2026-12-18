// Max 9: controle de envelopes para o efeito da propria faixa.
inlets=1;outlets=5;
function ownTrack(){var path='this_device canonical_parent';for(var i=0;i<32;i++){var o=new LiveAPI(path);if(!o.id)return null;if(o.type==='Track')return o;path=o.unquotedpath+' canonical_parent';}return null;}
function transition(id,role,amount,creative){
 try{var track=ownTrack();if(!track||Number(track.id)!==Number(id))return;var p=Math.max(0,Math.min(1,Number(amount)));if(!isFinite(p))return;
 // Incoming: comeca em agudos com reverb e retorna a faixa completa. Saida faz fade.
 var gain=role==='in'?Math.sin(p*Math.PI/2):Math.cos(p*Math.PI/2);
 var fx=creative===undefined?1:Number(creative);
 var cutoff=role==='in'?fx*30*(Math.pow(140,1-p)-1):0;
 var wet=fx*(role==='in'?0.6*(1-p):0.32*p);
 outlet(0,gain);outlet(1,cutoff);outlet(2,wet);outlet(3,role==='in'?fx*(1-p):0);outlet(4,role==='in'?1-fx*(1-p):1);
 }catch(e){post('[Transicao Deck] '+e+'\n');}
}
function reset(id){try{var t=ownTrack();if(t&&Number(t.id)===Number(id)){outlet(0,1);outlet(1,0);outlet(2,0);outlet(3,0);outlet(4,1);}}catch(e){post('[Transicao Deck] '+e+'\n');}}
