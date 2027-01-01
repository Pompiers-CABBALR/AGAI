const MONTH_FORMAT=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit'});

function publicationMonth(at=new Date()){
  const date=new Date(at);
  if(!Number.isFinite(date.getTime()))throw new Error('Date de publication invalide.');
  const parts=MONTH_FORMAT.formatToParts(date);
  const year=parts.find(part=>part.type==='year').value.padStart(4,'0');
  const month=parts.find(part=>part.type==='month').value;
  if(year.length!==4)throw new Error('Année incompatible avec le format des versions.');
  return year+month;
}

function nextVersion(previous,at=new Date()){
  const match=String(previous||'').trim().match(/^V([1-9]\d{3}(?:0[1-9]|1[0-2]))_(\d{4})$/);
  if(!match)throw new Error('Version précédente invalide : format VAAAAMM_NNNN attendu.');
  const month=publicationMonth(at),lastMonth=match[1];
  if(month<lastMonth)throw new Error('Le mois de publication précède la dernière version diffusée.');
  const sequence=month===lastMonth?Number(match[2])+1:1;
  if(sequence>9999)throw new Error('Compteur mensuel épuisé ; aucune remise à zéro dans le même mois.');
  return 'V'+month+'_'+String(sequence).padStart(4,'0');
}

if(require.main===module){
  try{
    const args=process.argv.slice(2);
    if(!(args.length===1||args.length===3&&args[1]==='--at'))throw new Error('Usage : node operations/prochaine-version-agai.cjs VAAAAMM_NNNN [--at date-ISO]');
    console.log(nextVersion(args[0],args.length===3?args[2]:new Date()));
  }catch(error){console.error(error.message);process.exitCode=1;}
}

module.exports={nextVersion,publicationMonth};
