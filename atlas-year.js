/* Dated atlas records are brought into memory only when the user selects a year. */
const atlasMinYear=1600,atlasMaxYear=2019;
const atlasYearValid=year=>Number.isInteger(year)&&year>=atlasMinYear&&year<=atlasMaxYear;
const atlasDateLabel=year=>year>=1886?'1 июля '+year+' г.':year+' г.';
let atlasYearsDb=null,atlasYearsPending=null;
async function loadAtlasYears(){
 if(atlasYearsDb)return atlasYearsDb;
 if(!atlasYearsPending)atlasYearsPending=fetch('./atlas-year-data.json').then(response=>{
  if(!response.ok)throw Error('Не удалось загрузить базу исторических границ.');
  return response.json();
 }).then(data=>{
  if(!data.records||!data.era||!Array.isArray(data.polygons))throw Error('Не удалось загрузить базу исторических границ.');
  return atlasYearsDb=data;
 }).catch(()=>{throw Error('Историческая карта пока не загрузилась. Открой ФлагМикс с интернетом и попробуй снова.');}).finally(()=>{atlasYearsPending=null;});
 return atlasYearsPending;
}
// Independent georeferenced records already shipped in the mixed-era editor.
// Except when an interval is documented, use only the exact known snapshot year.
const atlasYearExtras={
 'h-hawaii':[1815,1815],
 'h-prussia':[1907,1918],
 'h-rsfsr':[1989,1989],
 'h-sikkim':[1974,1974],
 'h-tuva':[1927,1929],
 'h-tuva-1935':[1935,1938],
};
function atlasGeometryAt(code,year,db=atlasYearsDb){
 if(!atlasYearValid(year)||!db)return null;
 const matches=(db.records[code]||[]).filter(([a,b])=>year>=a&&year<=b);
 if(matches.length){
  // When an early dataset records two administrations in a transition year,
  // use the latest one. The UAR is intentionally the union of Egypt and Syria.
  const sorted=matches.sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
  const ids=new Set((code==='h-uar'?sorted:sorted.slice(0,1)).map(x=>x[2]));
  return [...ids].flatMap(id=>db.polygons[id]);
 }
 const range=atlasYearExtras[code];
 if(range&&year>=range[0]&&year<=range[1])return unionGeometry(code);
 return null;
}
function atlasYearExclusion(code,year){
 const intervals=atlasYearsDb?.era[code];
 return intervals&&!intervals.some(([from,to])=>year>=from&&year<=to)?'флаг другой эпохи':'нет границ на эту дату';
}
