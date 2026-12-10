const $=id=>document.getElementById(id);
const map=L.map("map").setView([41.548,-87.512],11);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"&copy; OpenStreetMap contributors"}).addTo(map);
let routeLayer=null,markers=[],cameraLayers=[];
let lastRoute=null,lastFrom=null,lastTo=null,lastAvoid=false;
const VALHALLA="https://valhalla1.openstreetmap.de/route";
const OVERPASS=["https://overpass.deflock.org/api/interpreter","https://overpass-api.de/api/interpreter","https://overpass.kumi.systems/api/interpreter","https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
function status(t){$("status").textContent=t}
function clear(){lastRoute=null;lastFrom=null;lastTo=null;if(gpxObjectUrl){URL.revokeObjectURL(gpxObjectUrl);gpxObjectUrl=null;}if(routeLayer)map.removeLayer(routeLayer);markers.forEach(x=>map.removeLayer(x));cameraLayers.forEach(x=>map.removeLayer(x));markers=[];cameraLayers=[];$("summary").classList.add("hidden");$("directions").classList.add("hidden")}
async function geocode(q){const p=q.trim().split(",").map(Number);if(p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180)return[ p[0],p[1] ];const r=await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q="+encodeURIComponent(q),{headers:{Accept:"application/json"}});if(!r.ok)throw Error("Address lookup unavailable. Try again.");const d=await r.json();if(!d.length)throw Error("Could not find: "+q);return[+d[0].lat,+d[0].lon]}
function useGPS(){status("Finding your location…");if(!navigator.geolocation){status("Location is not supported by this browser.");return}navigator.geolocation.getCurrentPosition(p=>{$("start").value=p.coords.latitude.toFixed(5)+", "+p.coords.longitude.toFixed(5);map.setView([p.coords.latitude,p.coords.longitude],14);status("Current location added. Enter a destination.")},e=>status("Could not get location: "+e.message),{enableHighAccuracy:true,timeout:12000})}
$("locate").onclick=useGPS;$("use-location").onclick=useGPS;
function decode6(s){let i=0,lat=0,lon=0,out=[];while(i<s.length){let result=0,shift=0,b;do{b=s.charCodeAt(i++)-63;result|=(b&31)<<shift;shift+=5}while(b>=32);lat+=result&1?~(result>>1):result>>1;result=0;shift=0;do{b=s.charCodeAt(i++)-63;result|=(b&31)<<shift;shift+=5}while(b>=32);lon+=result&1?~(result>>1):result>>1;out.push([lat/1e6,lon/1e6])}return out}
function metersBetween(a,b){const rad=Math.PI/180,lat=(a[0]+b[0])*0.5*rad;const x=(b[1]-a[1])*rad*Math.cos(lat)*6371000,y=(b[0]-a[0])*rad*6371000;return Math.hypot(x,y)}
function pointSegmentDistance(p,a,b){const rad=Math.PI/180,lat=p[0]*rad,scale=6371000;const x1=(a[1]-p[1])*rad*Math.cos(lat)*scale,y1=(a[0]-p[0])*rad*scale,x2=(b[1]-p[1])*rad*Math.cos(lat)*scale,y2=(b[0]-p[0])*rad*scale;const dx=x2-x1,dy=y2-y1,t=Math.max(0,Math.min(1,-(x1*dx+y1*dy)/(dx*dx+dy*dy||1)));return Math.hypot(x1+t*dx,y1+t*dy)}
function nearRoute(camera,shape,limit){for(let i=1;i<shape.length;i++)if(pointSegmentDistance([camera.lat,camera.lon],shape[i-1],shape[i])<=limit)return true;return false}
function routeBounds(shape){const lats=shape.map(p=>p[0]),lons=shape.map(p=>p[1]);const pad=.015;return[Math.max(-90,Math.min(...lats)-pad),Math.max(-180,Math.min(...lons)-pad),Math.min(90,Math.max(...lats)+pad),Math.min(180,Math.max(...lons)+pad)]}
const CAMERA_DATA_URL="https://data.dontgetflocked.com/cameras.geojson.gz";
let cameraDatasetPromise=null;
async function loadCameraDataset(){
 if(cameraDatasetPromise)return cameraDatasetPromise;
 cameraDatasetPromise=(async()=>{
  const cacheName="waypoint-deflock-camera-data-v1";
  let response=null;
  if("caches" in window){try{const cache=await caches.open(cacheName);response=await cache.match(CAMERA_DATA_URL);if(!response){const net=await fetch(CAMERA_DATA_URL,{mode:"cors",headers:{Accept:"application/geo+json, application/json"}});if(!net.ok)throw Error("Camera inventory returned HTTP "+net.status);response=net.clone();await cache.put(CAMERA_DATA_URL,response.clone());response=net;}}catch(e){cameraDatasetPromise=null;throw Error("Could not load the published DeFlock camera inventory: "+e.message);}}
  else{response=await fetch(CAMERA_DATA_URL,{mode:"cors",headers:{Accept:"application/geo+json, application/json"}});if(!response.ok)throw Error("Camera inventory returned HTTP "+response.status);}
  const data=await response.json();
  if(data.type!=="FeatureCollection"||!Array.isArray(data.features)||data.features.length<50000)throw Error("The published camera inventory was incomplete or had an unexpected format. No route was shown.");
  return data.features;
 })();
 cameraDatasetPromise=cameraDatasetPromise.catch(error=>{cameraDatasetPromise=null;throw error;});
 return cameraDatasetPromise;
}
async function fetchCameras(shape){
 const box=routeBounds(shape),south=box[0],west=box[1],north=box[2],east=box[3];
 const features=await loadCameraDataset();
 const found=[];
 for(const feature of features){
  const coords=feature.geometry&&feature.geometry.coordinates;
  if(!coords||coords.length<2)continue;
  const lon=Number(coords[0]),lat=Number(coords[1]);
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<south||lat>north||lon<west||lon>east)continue;
  const p=feature.properties||{};
  const brand=p.brand||p.manufacturer||p.operator||"";
  found.push({id:String(p.osmType||"node")+"/"+String(p.osmId||p.id||found.length),lat,lon,tags:{"surveillance:type":"ALPR",brand,manufacturer:brand,operator:p.operator||"",direction:p.direction||""}});
 }
 return found;
}
function cameraExclusionRing(camera,radiusMeters=80,segments=12){
 const coords=[],latRad=camera.lat*Math.PI/180;
 for(let i=0;i<segments;i++){
  const a=2*Math.PI*i/segments;
  const dLat=(radiusMeters/111320)*Math.cos(a);
  const dLon=(radiusMeters/(111320*Math.cos(latRad)))*Math.sin(a);
  coords.push([camera.lon+dLon,camera.lat+dLat]);
 }
 coords.push(coords[0]);return coords;
}
async function getRoute(from,to,excluded){const body={locations:[{lat:from[0],lon:from[1]},{lat:to[0],lon:to[1]}],costing:"auto",units:"miles",language:"en-US",shape_format:"polyline6",exclude_locations:excluded.map(c=>({lat:c.lat,lon:c.lon})),exclude_polygons:excluded.map(c=>cameraExclusionRing(c,70))};const r=await fetch(VALHALLA,{method:"POST",headers:{"Content-Type":"application/json","X-Client-Id":"waypoint-camera-aware-web"},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||d.error||!d.trip)throw Error(d.error||d.error_message||"Routing service could not calculate this route.");const leg=d.trip.legs[0];return{shape:decode6(leg.shape),summary:d.trip.summary,maneuvers:leg.maneuvers||[]}}
function showCamera(c){const maker=(c.tags.manufacturer||c.tags.brand||"").toLowerCase();const name=maker.includes("flock")?"Flock Safety ALPR":(c.tags.manufacturer||c.tags.brand||"ALPR camera");const marker=L.circleMarker([c.lat,c.lon],{radius:6,color:"#fff",weight:1.5,fillColor:"#ff626e",fillOpacity:.95}).addTo(map);marker.bindPopup("<strong>"+name+"</strong><br>Mapped ALPR camera<br>Source: OpenStreetMap "+c.id);cameraLayers.push(marker)}
function sampleWaypoints(shape,max){if(shape.length<=max+2)return shape.slice(1,-1);const out=[];for(let i=1;i<=max;i++)out.push(shape[Math.round(i*(shape.length-1)/(max+1))]);return out}
let gpxObjectUrl=null;
function prepareExportLinks(){
 if(!lastRoute?.shape?.length||!lastFrom||!lastTo)return;
 const origin=lastFrom.join(","),destination=lastTo.join(",");
 const googleParams=new URLSearchParams({api:"1",origin,destination,travelmode:"driving"});
 const mid=sampleWaypoints(lastRoute.shape,3);
 if(mid.length)googleParams.set("waypoints",mid.map(p=>p.join(",")).join("|"));
 $("open-google").href="https://www.google.com/maps/dir/?"+googleParams.toString();
 const appleParams=new URLSearchParams({source:origin,destination,mode:"driving"});
 $("open-apple").href="https://maps.apple.com/directions?"+appleParams.toString();
 const pts=lastRoute.shape.map(([lat,lon])=>'<trkpt lat="'+lat+'" lon="'+lon+'"></trkpt>').join("");
 const xml='<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Waypoint" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>Waypoint calculated route</name><desc>Exact route geometry calculated by Waypoint. Camera avoidance is best-effort and based on incomplete mapped data.</desc></metadata><trk><name>Waypoint route</name><trkseg>'+pts+'</trkseg></trk></gpx>';
 if(gpxObjectUrl)URL.revokeObjectURL(gpxObjectUrl);
 gpxObjectUrl=URL.createObjectURL(new Blob([xml],{type:"application/gpx+xml"}));
 $("download-gpx").href=gpxObjectUrl;
 $("download-gpx").onclick=async event=>{
  event.preventDefault();
  const file=new File([xml],"waypoint-route.gpx",{type:"application/gpx+xml"});
  try{if(navigator.share){await navigator.share({files:[file],title:"Waypoint GPX route"});return;}}catch(err){if(err.name==="AbortError")return;}
  const dataUrl="data:application/gpx+xml;charset=utf-8,"+encodeURIComponent(xml);
  window.location.href=dataUrl;
  status("GPX opened. Use Safari Share, then Save to Files.");
 };
}
function renderDirections(maneuvers){const list=$("steps");list.innerHTML="";for(const m of maneuvers){const li=document.createElement("li");li.textContent=(m.instruction||"Continue")+(m.length>0?" · "+Number(m.length).toFixed(2)+" mi":"");list.appendChild(li)}$("directions").classList.remove("hidden")}
$("go").onclick=async()=>{const a=$("start").value.trim(),b=$("destination").value.trim();if(!a||!b){status("Enter both a starting point and destination.");return}const btn=$("go");btn.disabled=true;clear();try{const[from,to]=await Promise.all([geocode(a),geocode(b)]);status("Calculating the initial route…");let route=await getRoute(from,to,[]);let cameraMap=new Map();let excluded=[];const avoid=$("avoid-cameras").checked;if(avoid){for(let pass=0;pass<5;pass++){status(pass===0?"Loading DeFlock camera records and checking the route…":"Rechecking the adjusted route against DeFlock camera records…");const nearby=await fetchCameras(route.shape);for(const c of nearby)if(nearRoute(c,route.shape,500))cameraMap.set(c.id,c);excluded=Array.from(cameraMap.values());if(excluded.length>120)throw Error("Too many mapped cameras are close to this route for reliable exclusion. No route was displayed.");if(!excluded.length)break;status("Excluding "+excluded.length+" mapped camera locations with road-area buffers…");route=await getRoute(from,to,excluded);const fresh=await fetchCameras(route.shape);let added=0;for(const c of fresh)if(nearRoute(c,route.shape,350)&&!cameraMap.has(c.id)){cameraMap.set(c.id,c);added++}if(!added)break;excluded=Array.from(cameraMap.values())} }
const shape=route.shape;if(!shape.length)throw Error("The routing service returned an empty route.");const remaining=Array.from(cameraMap.values()).filter(c=>nearRoute(c,shape,35)).length;if(avoid&&remaining>0){for(const c of cameraMap.values())showCamera(c);map.fitBounds(L.latLngBounds(shape),{padding:[30,30]});throw Error("No route cleared the mapped cameras: "+remaining+" camera location(s) remain within 100 m. No route or export was provided.");}lastRoute=route;lastFrom=from;lastTo=to;lastAvoid=avoid;prepareExportLinks();routeLayer=L.polyline(shape,{color:"#49c6dd",weight:6,opacity:.95}).addTo(map);markers=[L.marker(from).addTo(map).bindPopup("Start"),L.marker(to).addTo(map).bindPopup("Destination")];map.fitBounds(routeLayer.getBounds(),{padding:[30,30]});const duration=Math.round((route.summary.time||0)/60),miles=Number(route.summary.length||0);for(const c of cameraMap.values())showCamera(c);let summary=miles.toFixed(1)+" miles · "+duration+" min estimated";if(avoid){summary+=" · "+excluded.length+" mapped camera location(s) checked";summary+=remaining===0?" · no mapped cameras detected within 35 m of this route":" · WARNING: "+remaining+" mapped camera(s) remain close to this route"}$("summary").textContent=summary;$("summary").classList.remove("hidden");renderDirections(route.maneuvers);if(!avoid)status("Standard route displayed. Camera avoidance is turned off.");else if(remaining===0)status("Route checked against available DeFlock/OpenStreetMap ALPR records. Coverage is incomplete; unmapped cameras may still exist.");else status("Warning: the available routing service could not fully clear all mapped camera locations from the route. Review the red markers.");}catch(e){status((e.message||"Something went wrong.")+" No ordinary route has been substituted.");}finally{btn.disabled=false}};
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));