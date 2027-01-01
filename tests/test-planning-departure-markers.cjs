const test=require('node:test'),assert=require('node:assert/strict');
const {setup,render,rowCells,p}=require('./helpers/planning-departure-fixture.cjs');
test('X1 et X2 suivent le rang déjà affiché, même si le catalogue est fourni dans un autre ordre',()=>{
 const h=setup();h.c.PIQUETS[h.wk]=[p('VTU-01'),p('VTU-02',{debut:'10:00',fin:'12:00'})];const cells=rowCells(render(h));
 assert.equal(cells[0].text,'X1');assert.equal(cells[2].text,'X2');assert.match(cells[0].html,/VTU — 1er départ/);assert.match(cells[2].html,/VTU — 2e départ/);
 assert.match(h.element('astr-legende').innerHTML,/X1.*1er départ/);assert.match(h.element('astr-legende').innerHTML,/X2.*2e départ/);
});
test('le premier départ VPI conserve son propre rang et les autres agents ne reçoivent pas ses croix',()=>{
 const h=setup();h.c.PIQUETS[h.wk]=[p('VPI-01')];const html=render(h);assert.equal(rowCells(html)[0].text,'X1');assert.match(rowCells(html)[0].html,/VPI — 1er départ/);assert.equal(rowCells(html,0,'Bob Test')[0].text,'');
});
test('les horaires individuels priment sur la plage générale du piquet',()=>{
 const h=setup();h.c.PIQUETS[h.wk]=[p('VTU-02',{debut:'08:00',fin:'14:00',membres:[{login:'alice',hDebut:'10:00',hFin:'12:00'}]})];const cells=rowCells(render(h));
 assert.equal(cells[0].text,'');assert.equal(cells[2].text,'X2');assert.equal(cells[4].text,'');
});
test('nuit et fin exclusive : le rang reste sur les seules heures réellement affectées',()=>{
 const h=setup();h.c.PIQUETS[h.wk]=[p('VTU-02',{debut:'22:00',fin:'02:00'})];const cells=rowCells(render(h));assert.equal(cells[13].text,'');assert.equal(cells[14].text,'X2');assert.equal(cells[17].text,'X2');assert.equal(cells[18].text,'');
});
test('le créneau avant le début d’astreinte reste rattaché à la bonne journée',()=>{
 const h=setup();h.c.PIQUETS[h.wk]=[p('VTU-02',{debut:'00:00',fin:'06:00'})];const html=render(h);assert.equal(rowCells(html,0)[16].text,'X2');assert.equal(rowCells(html,1)[16].text,'');
});
test('deux rangs simultanés restent visibles sans modifier les affectations',()=>{
 const h=setup();h.c.PIQUETS[h.wk]=[p('VTU-02'),p('VTU-01')];const cells=rowCells(render(h));assert.equal(cells[0].text,'X1/X2');assert.match(cells[0].html,/1er départ.*2e départ|2e départ.*1er départ/);
});
test('une indisponibilité ou une absence de saisie garde son avertissement avec le rang',()=>{
 for(const value of [false,undefined]){const h=setup();h.c.PIQUETS[h.wk]=[p('VTU-02')];if(value===undefined)delete h.dispos.alice['0_0'];else h.dispos.alice['0_0']=value;const cell=rowCells(render(h))[0];assert.equal(cell.text,'X2!');assert.match(cell.html,/astr-piquet-conflict/);assert.match(cell.html,/affectation à vérifier/);assert.doesNotMatch(cell.html,/#DCFCE7/);}
});
test('les absences et formations restent prioritaires sur tout marqueur de départ',()=>{
 const h=setup();h.users[0]._personnelPeriods=[{kind:'arret',start:'2026-10-19'}];h.c.PIQUETS[h.wk]=[p('VTU-01')];const cell=rowCells(render(h))[0];assert.equal(cell.text,'—');assert.match(cell.html,/astr-personnel-unavailable/);
});
test('un ancien engin non identifié garde X avec un libellé échappé',()=>{
 const h=setup();h.c.PIQUETS[h.wk]=[p('<img src=x onerror=alert(1)>')];const cell=rowCells(render(h))[0];assert.equal(cell.text,'X');assert.match(cell.html,/rang non identifié/);assert.doesNotMatch(cell.html,/<img/);
});
test('les grilles aux pas de 15 et 30 minutes conservent leurs horaires et données',()=>{
 for(const gran of [15,30]){const h=setup();h.c.EQUIPES[0].granularity=gran;for(let d=0;d<7;d++)for(let i=0;i<1440/gran;i++)h.dispos.alice[d+'_'+i]=true;h.c.PIQUETS[h.wk]=[p('VTU-02')];const cells=rowCells(render(h));assert.equal(cells.length,1440/gran);assert.equal(cells[0].text,'X2');assert.equal(cells[120/gran].text,'');}
});

