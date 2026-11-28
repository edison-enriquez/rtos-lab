// Ruta de aprendizaje: cada reto empieza fallando (salvo los de solo predicción) y su solución de referencia aprueba todo
const test=require('node:test'),assert=require('node:assert');
const R=require('../src/core.js'),RU=require('../src/ruta.js')(R);
test('33 pasos en 7 niveles; 15 jugables',()=>{assert.equal(RU.STEPS.length,33);assert.equal(RU.LEVELS.length,7);assert.equal(RU.playable.length,15);});
for(const st of RU.playable){
  test('reto '+st.id+' · '+st.title,()=>{const info=RU.startInfo(st);
    const S0=st.start(),e0=RU.evaluate(st,S0,RU.runSims(S0,3),info);
    if(!(st.pred&&st.pred.required))assert.ok(e0.some(x=>!x.ok),'el diseño de inicio ya aprueba');
    const S1=st.start();st.solve(S1,info);const e1=RU.evaluate(st,S1,RU.runSims(S1,3),info);
    const bad=e1.filter(x=>!x.ok);assert.equal(bad.length,0,bad.map(x=>x.t.label+': '+x.detail).join(' | '));
    if(st.pred&&st.pred.type==='choice')assert.ok(RU.checkPred(st,info,st.pred.answer));
    if(st.pred&&st.pred.type==='num')assert.ok(RU.checkPred(st,info,info.answer));});}
