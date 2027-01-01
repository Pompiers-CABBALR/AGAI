const test=require('node:test');
const assert=require('node:assert/strict');
const {nextVersion,publicationMonth}=require('../operations/prochaine-version-agai.cjs');

for(const [label,previous,at,expected] of [
  ['janvier déjà diffusé : le numéro continue à croître','V202701_0063','2027-01-15T12:00:00Z','V202701_0064'],
  ['février repart à un après le compteur élevé de janvier','V202701_0063','2027-02-01T12:00:00Z','V202702_0001'],
  ['deuxième publication du mois','V202702_0001','2027-02-02T12:00:00Z','V202702_0002'],
  ['mars repart à un','V202702_0008','2027-03-01T12:00:00Z','V202703_0001'],
  ['décembre vers janvier : année et compteur changent ensemble','V202712_9999','2028-01-01T12:00:00Z','V202801_0001'],
  ['un mois sans publication ne produit aucun compteur supplémentaire','V202701_0063','2027-04-04T12:00:00Z','V202704_0001'],
  ['dernière minute de janvier en heure de Paris','V202701_0063','2027-01-31T22:59:59Z','V202701_0064'],
  ['première minute de février en heure de Paris','V202701_0063','2027-01-31T23:00:00Z','V202702_0001'],
  ['dernière minute de juillet en heure de Paris','V202707_0008','2027-07-31T21:59:59Z','V202707_0009'],
  ['première minute d’août en heure de Paris','V202707_0008','2027-07-31T22:00:00Z','V202708_0001']
])test(label,()=>assert.equal(nextVersion(previous,at),expected));

test('les versions mal formées et les mois inexistants sont refusés',()=>{
  for(const previous of ['',null,'V202700_0001','V202713_0001','V202701_1','202701_0001']){
    assert.throws(()=>nextVersion(previous,'2027-02-01T12:00:00Z'),/Version précédente invalide/);
  }
});

test('une horloge antérieure au mois déjà publié ne produit aucune version plus ancienne',()=>{
  assert.throws(()=>nextVersion('V202702_0001','2027-01-01T12:00:00Z'),/précède la dernière version/);
});

test('le compteur ne boucle pas à un dans le même mois',()=>{
  assert.throws(()=>nextVersion('V202702_9999','2027-02-02T12:00:00Z'),/Compteur mensuel épuisé/);
  assert.equal(nextVersion('V202702_9999','2027-03-01T12:00:00Z'),'V202703_0001');
});

test('une date invalide est refusée',()=>assert.throws(()=>publicationMonth('date invalide'),/Date de publication invalide/));
