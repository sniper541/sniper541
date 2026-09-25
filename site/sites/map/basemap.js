'use strict';
let mapLanguage='ru';
try{mapLanguage=localStorage.getItem('map-language')==='en'?'en':'ru';}catch{}
const baseStyleCache=new Map();
function localName(feature){return feature.get('name_'+mapLanguage)||feature.get('name_en')||feature.get('name')||'';}
function baseStyle(feature,resolution){
 const layer=feature.get('layer'),kind=feature.get('kind'),zoom=Math.log2(156543.03392804097/resolution);
 const fill=(color,z)=>new ol.style.Style({fill:new ol.style.Fill({color}),zIndex:z});
 const line=(color,width,z,dash)=>new ol.style.Style({stroke:new ol.style.Stroke({color,width,lineDash:dash}),zIndex:z});
 const label=(size,color,z,placement='point',text=localName(feature))=>text?new ol.style.Style({text:new ol.style.Text({text,font:`500 ${size}px Manrope, Arial, sans-serif`,fill:new ol.style.Fill({color}),stroke:new ol.style.Stroke({color:'#18201f',width:3}),placement,padding:[3,5,3,5],overflow:false}),zIndex:z}):undefined;
 const key=layer+':'+kind+':'+Math.floor(zoom)+':'+feature.get('admin_level')+':'+feature.get('disputed');
 if(baseStyleCache.has(key))return baseStyleCache.get(key);
 let style;
 if(layer==='ocean'||layer==='water_polygons')style=fill('#172d38',1);
 else if(layer==='land')style=fill(['forest','wood','grass','meadow','park','scrub'].includes(kind)?'#23372c':'#29332e',0);
 else if(layer==='sites')style=fill(['park','garden','cemetery'].includes(kind)?'#294131':'#30352f',2);
 else if(layer==='buildings')style=zoom>=14?fill('#3d443e',3):undefined;
 else if(layer==='street_polygons'||layer==='bridges'||layer==='pier_polygons')style=fill('#4a5047',4);
 else if(layer==='water_lines')style=line('#295469',zoom>13?2:1,3);
 else if(layer==='boundaries'){
  if(feature.get('maritime'))return;
  style=line('#788477',feature.get('admin_level')===2?1.2:.7,4,feature.get('disputed')?[3,4]:[6,4]);
 }
 else if(layer==='streets'){
  const major=['motorway','trunk','primary','secondary'].includes(kind);
  if(!major&&zoom<11)return;
  style=line(major?'#8d8668':'#515e52',major?(zoom>13?3:1.4):(zoom>15?2:1),5);
 }
 else if(layer==='ferries')style=line('#467180',1,4,[3,5]);
 else if(layer==='boundary_labels'){
  if(feature.get('admin_level')!==2&&zoom<7)return;
  if(zoom>9)return;
  return label(feature.get('admin_level')===2?13:11,'#b2c1ac',8);
 }
 else if(layer==='place_labels'){
  return label(['capital','city'].includes(kind)?13:11,'#e0e5db',10);
 }
 else if(layer==='street_labels')return zoom>=13?label(11,'#c7cfc0',9,'line'):undefined;
 else if(layer==='water_polygons_labels')return zoom>=7?label(11,'#83adbf',8):undefined;
 else if(layer==='water_lines_labels')return zoom>=13?label(10,'#83adbf',8,'line'):undefined;
 else if(layer==='pois'||layer==='public_transport')return zoom>=15?label(10,'#b8c6ab',8):undefined;
 else if(layer==='addresses')return zoom>=17?label(10,'#bbc3b6',7,'point',String(feature.get('housenumber')||'')):undefined;
 if(style)baseStyleCache.set(key,style);
 return style;
}
const translatedSource=new ol.source.VectorTile({format:new ol.format.MVT(),url:'https://vector.openstreetmap.org/shortbread_v1/{z}/{x}/{y}.mvt',maxZoom:14,attributions:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'});
const translatedBasemap=new ol.layer.VectorTile({source:translatedSource,background:'#222b27',declutter:true,style:baseStyle});
document.querySelectorAll('[data-map-language]').forEach(button=>{
 button.setAttribute('aria-pressed',String(button.dataset.mapLanguage===mapLanguage));
 button.onclick=()=>{mapLanguage=button.dataset.mapLanguage;try{localStorage.setItem('map-language',mapLanguage);}catch{}translatedBasemap.changed();document.querySelectorAll('[data-map-language]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mapLanguage===mapLanguage)));};
});
