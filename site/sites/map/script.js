'use strict';
const $ = id => document.getElementById(id);
let places = [], revision = '', password = '', editing = false, busy = false, selected = null, draft = null, loaded = false;
const status = (message, error = false) => { $('status').textContent = message; $('status').classList.toggle('error', error); };
if (typeof ol === 'undefined') { status('Карта не загрузилась. Проверьте подключение и обновите страницу.', true); throw new Error('OpenLayers unavailable'); }
const markers = new ol.source.Vector(), draftSource = new ol.source.Vector();
const pinStyle = color => new ol.style.Style({image:new ol.style.Circle({radius:7,fill:new ol.style.Fill({color}),stroke:new ol.style.Stroke({color:'#36543b',width:3})})});
const view = new ol.View({center:ol.proj.fromLonLat([55,40]),zoom:3,minZoom:2,maxZoom:19});
const map = new ol.Map({target:'map',view,layers:[
 translatedBasemap,
 new ol.layer.Vector({source:markers,style:pinStyle('#c4e899')}),
 new ol.layer.Vector({source:draftSource,style:pinStyle('#f3b573')})
],controls:[new ol.control.Zoom({zoomInTipLabel:'Приблизить',zoomOutTipLabel:'Отдалить'}),new ol.control.Attribution({collapsible:false})]});
const popupElement=document.createElement('div');popupElement.className='atlas-popup';
const popupClose=document.createElement('button');popupClose.type='button';popupClose.textContent='×';popupClose.setAttribute('aria-label','Закрыть место');
const popupBody=document.createElement('div');popupElement.append(popupClose,popupBody);
const popupOverlay=new ol.Overlay({element:popupElement,positioning:'bottom-center',offset:[0,-16],autoPan:{animation:{duration:200}}});map.addOverlay(popupOverlay);
popupClose.onclick=()=>popupOverlay.setPosition(undefined);
function showPlace(p){popupBody.replaceChildren(popup(p));popupOverlay.setPosition(ol.proj.fromLonLat([p.longitude,p.latitude]));}
function centerPlace(p,zoom){view.animate({center:ol.proj.fromLonLat([p.longitude,p.latitude]),zoom,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:300});}
new ResizeObserver(()=>map.updateSize()).observe($('map'));
async function api(path, options = {}) {
 const response = await fetch('/map/api/'+path, {...options, headers:{'Content-Type':'application/json','X-Edit-Password':password,...options.headers},cache:'no-store'});
 let data; try { data = await response.json(); } catch { throw new Error('Сервис сохранения недоступен. Попробуйте позже.'); }
 if (!response.ok) throw new Error(data.error || 'Не удалось выполнить запрос');
 return data;
}
function fit(){if(markers.getFeatures().length)view.fit(markers.getExtent(),{padding:[45,45,45,45],maxZoom:10});}
function popup(place){const box=document.createElement('div'),title=document.createElement('strong');title.textContent=place.name;box.append(title);if(place.date){const p=document.createElement('p');p.textContent=place.date;box.append(p);}if(place.note){const p=document.createElement('p');p.textContent=place.note;box.append(p);}return box;}
function render(){
 markers.clear();popupOverlay.setPosition(undefined);
 places.forEach(p=>{markers.addFeature(new ol.Feature({geometry:new ol.geom.Point(ol.proj.fromLonLat([p.longitude,p.latitude])),place:p}));});
 $('count').textContent=places.length;renderList();
}
function renderList(){
 const list=$('places');list.replaceChildren();const query=$('filter').value.toLocaleLowerCase();
 places.forEach((p,i)=>{
  if(!p.name.toLocaleLowerCase().includes(query))return;
  const row=document.createElement('div');row.className='place-row';
  const number=document.createElement('span');number.className='place-number';number.textContent=String(i+1).padStart(2,'0');
  const open=document.createElement('button');open.className='place-open';const name=document.createElement('strong');name.textContent=p.name;const detail=document.createElement('small');detail.textContent=p.date||`${p.latitude.toFixed(2)}° · ${p.longitude.toFixed(2)}°`;open.append(name,detail);open.onclick=()=>{centerPlace(p,11);showPlace(p);if(innerWidth<801)$('map').scrollIntoView({behavior:'smooth'});};row.append(number,open);
  if(editing){const controls=document.createElement('div');controls.className='place-tools';const edit=document.createElement('button');edit.textContent='✎';edit.setAttribute('aria-label','Изменить '+p.name);edit.disabled=busy;edit.onclick=()=>selectPlace(p,i);const remove=document.createElement('button');remove.textContent='×';remove.setAttribute('aria-label','Удалить '+p.name);remove.disabled=busy;remove.onclick=async()=>{if(busy||!confirm(`Удалить «${p.name}» с карты?`))return;const next=places.filter((_,index)=>index!==i);await save(next);};controls.append(edit,remove);row.append(controls);}list.append(row);
 });
 if(!list.children.length){const empty=document.createElement('p');empty.className='hint';empty.textContent=places.length?'Совпадений нет.':'Здесь появятся посещённые места. Добавьте первое в режиме редактирования.';list.append(empty);}
}
function cancel(){selected=null;$('place-form').hidden=true;draftSource.clear();draft=null;}
function selectPlace(p,index=null){if(busy)return;selected={...p,index};$('place-form').hidden=false;$('place-name').value=p.name||'';$('place-date').value=p.date||'';$('place-note').value=p.note||'';$('coords').textContent=`${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`;$('form-title').textContent=index===null?'Новое место':'Редактирование места';$('save-place').textContent=index===null?'Добавить на карту':'Сохранить изменения';draftSource.clear();popupOverlay.setPosition(undefined);draft=new ol.Feature(new ol.geom.Point(ol.proj.fromLonLat([p.longitude,p.latitude])));draftSource.addFeature(draft);centerPlace(p,Math.max(view.getZoom(),8));$('place-name').focus();}
function setBusy(value){busy=value;$('save-place').disabled=value;$('edit-toggle').disabled=value;$('cancel-place').disabled=value;renderList();}
async function save(next){if(busy||!loaded)return false;setBusy(true);status('Сохраняю…');try{const result=await api('places',{method:'POST',body:JSON.stringify({places:next,revision})});places=next;revision=result.revision;cancel();render();status('Сохранено на сайте');return true;}catch(error){status(error.message+' Изменения не сохранены.',true);return false;}finally{setBusy(false);}}
$('edit-toggle').onclick=()=>{if(editing){editing=false;password='';$('editor').hidden=true;$('edit-toggle').textContent='Редактировать';cancel();renderList();status('Режим просмотра');}else{$('login').hidden=!$('login').hidden;if(!$('login').hidden)$('password').focus();}};
$('login').onsubmit=async e=>{e.preventDefault();password=$('password').value;try{await api('auth',{method:'POST'});editing=true;$('login').hidden=true;$('password').value='';$('editor').hidden=false;$('edit-toggle').textContent='Завершить';renderList();status('Режим редактирования включён');}catch(error){password='';status(error.message,true);}};
$('search-form').onsubmit=async e=>{e.preventDefault();const query=$('search').value.trim();$('search-button').disabled=true;$('results').replaceChildren();status('Ищу место…');try{const results=await api('search?q='+encodeURIComponent(query));results.forEach(p=>{const b=document.createElement('button');b.type='button';b.className='result';b.textContent=p.name;b.onclick=()=>{selectPlace({...p,name:p.name.split(',')[0]});$('results').replaceChildren();};$('results').append(b);});status(results.length?'Выберите место из результатов':'Ничего не найдено. Уточните запрос или нажмите на карту.');}catch(error){status(error.message,true);}finally{$('search-button').disabled=false;}};
$('place-form').onsubmit=async e=>{e.preventDefault();if(!selected||busy)return;const p={...selected,name:$('place-name').value.trim(),date:$('place-date').value,note:$('place-note').value.trim()};if(!p.name)return;const index=p.index;delete p.index;const next=places.map(p=>({...p}));if(index===null)next.push(p);else next[index]=p;await save(next);};
map.on('singleclick',e=>{
 const feature=map.forEachFeatureAtPixel(e.pixel,f=>f.get('place')?f:undefined,{hitTolerance:8});
 if(feature&&feature.get('place')){showPlace(feature.get('place'));return;}
 popupOverlay.setPosition(undefined);
 if(editing&&!busy){const [lng,lat]=ol.proj.toLonLat(e.coordinate);selectPlace({name:'',latitude:lat,longitude:((lng+180)%360+360)%360-180});}
});
map.on('pointermove',e=>{if(!e.dragging)map.getTargetElement().style.cursor=map.forEachFeatureAtPixel(e.pixel,f=>f.get('place')?true:undefined)?'pointer':editing?'crosshair':'';});
$('cancel-place').onclick=cancel;$('filter').oninput=renderList;$('fit').onclick=fit;
window.addEventListener('beforeunload',e=>{if(selected||busy){e.preventDefault();e.returnValue='';}});
(async()=>{try{const data=await api('places');places=data.places;revision=data.revision;loaded=true;render();fit();status('Все места загружены');}catch(error){status(error.message+' Обновите страницу, чтобы повторить.',true);$('edit-toggle').disabled=true;}})();
