const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('index.html');

test('le calendrier commun suit Astreintes et reste accessible à tout agent connecté',()=>{
  assert.ok(html.indexOf('id="nav-astreintes"')<html.indexOf('id="nav-calendrier"'));
  assert.ok(html.indexOf('id="nav-calendrier"')<html.indexOf('id="nav-formation"'));
  assert.match(read('modules/02-auth-js-partie-1-2-structure-casernes-numerotation.js'),
    /navCalendrier\.classList\.toggle\('hidden',!CU\)/);
  assert.match(html,/id="cal-annuel"[^>]*><div id="astr-garde-body"/);
  assert.match(html,/id="cal-fmpa"[\s\S]*?id="fmpa-plan-root"/);
  assert.doesNotMatch(html,/id="form-tab-calendrier"/);
});

test('la saisie prévisionnelle des week-ends reste dans son sous-menu Astreintes',()=>{
  assert.match(html,/id="astr-btn-weekend"[^>]*showAstrTab\('weekend',this\)/);
  assert.match(html,/id="astr-weekend"[^>]*><div id="astr-weekend-body"/);
  assert.match(read('modules/12-astreintes-js.js'),/if\(sub==='weekend'\)rAstrWeekend\(\)/);
  const weekend=read('modules/31-weekend-forecast-js.js');
  assert.match(weekend,/function rAstrWeekend\(\)[\s\S]*?body\.innerHTML=weekendForecastYearNavigation\(\)\+\(weekendForecastPanel\(WEEKEND_FORECAST_YEAR\)/);
  const annual=read('modules/18-planning-annuel-js.js');
  const renderer=annual.slice(annual.indexOf('function rAstrGarde(){'),annual.indexOf('function setGardeSlot(',annual.indexOf('function rAstrGarde(){')));
  assert.doesNotMatch(renderer,/weekendForecastPanel\(/);
  assert.match(annual,/function openGardeWeek\(wk\)[\s\S]*?showT\('astreintes'/);
});
