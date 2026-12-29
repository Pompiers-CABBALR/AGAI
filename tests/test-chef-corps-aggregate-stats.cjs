const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

for(const file of ['modules/05-admin-js-partie-1-2-vues-globales-superadmin.js','app.js']){
  const source=fs.readFileSync(file,'utf8');
  const refresh=source.slice(source.indexOf('async function refreshChefCorpsStats('),
    source.indexOf('async function refreshChefCorpsStaffing('));
  const render=source.slice(source.indexOf('function getIvsForCC(){'),
    source.indexOf('// Gestion comptes spéciaux',source.indexOf('function getIvsForCC(){')));
  test(`${file}: le chef de corps lit les comptages agrégés, sans fiches locales`,async()=>{
    const body={innerHTML:''},nav={innerHTML:''};
    let calls=0;
    const stations=[{id:'CIS05',nom:'UT Exemple',code:'EXE',couleur:'#123456'}];
    const ctx={CU:{l:'chef'},ccAnnee:2026,ccMois:0,ccVue:'annuel',ccCaserne:'all',
      CC_STATS_ROWS:[],CC_STATS_YEAR:null,CC_STATS_LOADING:false,CC_STATS_ERROR:false,
      MOIS_NOMS:['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'],
      NAT:[{l:'Sauvetage',i:'🚒'}],COM:['Exempleville'],
      document:{getElementById:id=>id==='cc-body'?body:id==='cc-nav'?nav:null},
      OP_CASERNES:()=>stations,sortedCasernesForDisplay:items=>items,
      statsInterventionInPeriod:(iv,prefix)=>iv.h.startsWith(prefix),
      statsCommunesIntervenuesEnPremier:()=>['Exempleville'],
      etatMajorReadRpc:async(name,params)=>{calls++;assert.equal(name,'agai_chef_corps_aggregate_stats');
        assert.equal(params.p_year,2026);return [{caserne_id:'CIS05',month:12,nature:'Sauvetage',commune:'Exempleville',total:3}];}};
    const helpers=fs.readFileSync('modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js','utf8');
    vm.runInNewContext(helpers.slice(helpers.indexOf('const PILP_STAT_NATURE='),helpers.indexOf('function statsCommunesIntervenuesEnPremier('))+refresh+render,ctx);
    await ctx.refreshChefCorpsStats(true);
    assert.equal(calls,1);
    assert.match(body.innerHTML,/>3<\/div>/);
    assert.match(body.innerHTML,/UT Exemple/);
    assert.doesNotMatch(body.innerHTML,/Dont nids de frelons|pilp-stats-total/);
    ctx.ccVue='nat-mois';ctx.renderChefCorpsBody();assert.match(body.innerHTML,/Nid de frelons asiatiques - PILP/);ctx.ccVue='annuel';
    assert.doesNotMatch(refresh+render,/CASERNE_DATA\[c\.id\]/);
    ctx.etatMajorReadRpc=async()=>{throw new Error('offline');};
    await ctx.refreshChefCorpsStats(true);
    assert.match(body.innerHTML,/Statistiques indisponibles/);
    assert.doesNotMatch(body.innerHTML,/Aucune intervention pour cette période/);
  });
}
