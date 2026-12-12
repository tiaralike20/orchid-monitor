'use strict';

// ORCHID MONITOR V6 — centralized history.
// Token Blynk hanya disimpan di Netlify Functions.
const API_URL = '/.netlify/functions/shared-sensor';
const POLL_INTERVAL_MS = 5000;
const DATA_TIMEOUT_MS = 15000;
const MAX_HISTORY = 2000;
const STORAGE = {
  history: 'orchidMonitorHistoryV6',
  limits: 'orchidMonitorLimitsV2',
  profile: 'orchidMonitorProfileV2'
};
const LAST_READING_KEY = 'orchidMonitorLastReadingV6';
const REFERENCE_KEY = 'orchidMonitorReferenceV5';
const ENV_REFERENCES = {
  field: { tempMin: 24, tempMax: 25.1, humidityMin: 63.5, humidityMax: 70.5 },
  literature: { tempMin: 23, tempMax: 27, humidityMin: 70, humidityMax: 85 }
};
const DEFAULT_LIMITS = ENV_REFERENCES.literature;
const VALIDATION_DATA = [
  { time: '13:40', temp: 25.1, in: 24.5, out: 24.1, rh: 64.0, refRh: 63 },
  { time: '13:41', temp: 25.1, in: 24.5, out: 24.1, rh: 63.7, refRh: 62 },
  { time: '13:42', temp: 24.9, in: 24.3, out: 24.0, rh: 63.5, refRh: 62 },
  { time: '13:43', temp: 24.8, in: 24.2, out: 23.9, rh: 64.4, refRh: 61 },
  { time: '13:44', temp: 24.7, in: 24.1, out: 23.7, rh: 66.1, refRh: 61 },
  { time: '13:45', temp: 24.7, in: 24.1, out: 24.5, rh: 67.7, refRh: 61 },
  { time: '13:46', temp: 24.5, in: 24.0, out: 24.2, rh: 68.7, refRh: 62 },
  { time: '13:47', temp: 24.4, in: 24.0, out: 23.9, rh: 70.0, refRh: 62 },
  { time: '13:48', temp: 24.3, in: 24.0, out: 23.7, rh: 69.0, refRh: 62 },
  { time: '13:49', temp: 24.3, in: 23.9, out: 23.5, rh: 68.4, refRh: 63 },
  { time: '13:50', temp: 24.2, in: 23.9, out: 23.4, rh: 67.1, refRh: 63 },
  { time: '13:51', temp: 24.2, in: 23.9, out: 23.3, rh: 66.2, refRh: 63 },
  { time: '13:52', temp: 24.1, in: 23.8, out: 23.3, rh: 65.7, refRh: 63 },
  { time: '13:53', temp: 24.1, in: 23.7, out: 23.2, rh: 65.0, refRh: 62 },
  { time: '13:54', temp: 24.1, in: 23.7, out: 23.1, rh: 64.6, refRh: 62 },
  { time: '13:55', temp: 24.0, in: 23.7, out: 23.0, rh: 65.7, refRh: 62 },
  { time: '13:56', temp: 24.0, in: 23.6, out: 23.0, rh: 67.2, refRh: 62 },
  { time: '13:57', temp: 24.1, in: 23.6, out: 23.0, rh: 68.2, refRh: 62 },
  { time: '13:58', temp: 24.1, in: 23.5, out: 23.0, rh: 69.0, refRh: 62 },
  { time: '13:59', temp: 24.1, in: 23.5, out: 23.0, rh: 70.5, refRh: 63 }
];
const $ = id => document.getElementById(id);
function loadJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { console.warn('Cache lokal tidak dapat disimpan:', error); }
}
function validLimits(v) {
  return v && ['tempMin','tempMax','humidityMin','humidityMax'].every(k => Number.isFinite(v[k])) && v.tempMin < v.tempMax && v.humidityMin < v.humidityMax;
}
let limits = loadJSON(STORAGE.limits, DEFAULT_LIMITS);
if (!validLimits(limits)) limits = { ...DEFAULT_LIMITS };
let profile = loadJSON(STORAGE.profile, {});
if (!profile || typeof profile !== 'object') profile = {};
let referenceMode = loadJSON(REFERENCE_KEY, 'literature');
if (!['field','literature','custom'].includes(referenceMode)) referenceMode = 'literature';
if (ENV_REFERENCES[referenceMode]) limits = { ...ENV_REFERENCES[referenceMode] };
let historyData = normalizeHistory(loadJSON(STORAGE.history, []));
let lastReading = normalizeHistory([loadJSON(LAST_READING_KEY, null)])[0] || historyData.at(-1) || null;
let sensorState = 'waiting';
let historySyncOK = false;
let requestRunning = false;
let toastTimer;
let pollTimer;
function setText(id, value) { if ($(id)) $(id).textContent = value; }
function setHTML(id, value) { if ($(id)) $(id).innerHTML = value; }
function num(value, digits = 1) {
  return Number(value).toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function dateTime(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('id-ID', { dateStyle:'medium', timeStyle:'medium' });
}
function showToast(message) {
  const toast = $('toast'); if (!toast) return;
  toast.textContent = message; toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}
function statusFor(temp, humidity) {
  return temp < limits.tempMin || temp > limits.tempMax || humidity < limits.humidityMin || humidity > limits.humidityMax ? 'PERLU PERHATIAN' : 'SESUAI AMBANG';
}
function statusClass(status) { return status === 'SESUAI AMBANG' ? 'good' : 'alert'; }
function normalizeHistory(rows) {
  if (!Array.isArray(rows)) return [];
  const unique = new Map();
  for (const r of rows) {
    if (!r || r.temp == null || r.humidity == null || r.temp === '' || r.humidity === '') continue;
    const temp = Number(r.temp), humidity = Number(r.humidity), t = Date.parse(r.timestamp);
    if (!Number.isFinite(temp) || !Number.isFinite(humidity) || !Number.isFinite(t) || temp < -40 || temp > 80 || humidity < 0 || humidity > 100) continue;
    const timestamp = new Date(t).toISOString();
    unique.set(timestamp, {timestamp, temp, humidity, sequence:r.sequence == null ? '' : String(r.sequence), latency:Number.isFinite(r.latency) ? r.latency : null});
  }
  return [...unique.values()].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)).slice(-MAX_HISTORY);
}
function calculateStats(data = historyData) {
  if (!data.length) return null;
  const temps = data.map(x => x.temp), rhs = data.map(x => x.humidity);
  const compliant = data.filter(x => statusFor(x.temp,x.humidity) === 'SESUAI AMBANG').length;
  const avg = a => a.reduce((s,v)=>s+v,0)/a.length;
  return { count:data.length, avgTemp:avg(temps), maxTemp:Math.max(...temps), minTemp:Math.min(...temps), avgHumidity:avg(rhs), maxHumidity:Math.max(...rhs), minHumidity:Math.min(...rhs), compliant, violations:data.length-compliant, compliance:compliant/data.length*100 };
}
function updateCurrentReading(temp, humidity, timestamp) {
  const status = statusFor(temp,humidity);
  ['temperature','monitorTemp'].forEach(id=>setHTML(id,`${num(temp)}<small>°C</small>`));
  ['humidity','monitorHumidity'].forEach(id=>setHTML(id,`${num(humidity)}<small>%</small>`));
  setText('tempStatus',temp < limits.tempMin || temp > limits.tempMax ? 'Di luar ambang yang diatur' : 'Dalam ambang yang diatur');
  setText('humidityStatus',humidity < limits.humidityMin || humidity > limits.humidityMax ? 'Di luar ambang yang diatur' : 'Dalam ambang yang diatur');
  setText('monitorTempRange',`Ambang: ${num(limits.tempMin)}–${num(limits.tempMax)} °C`);
  setText('monitorHumidityRange',`Ambang: ${num(limits.humidityMin)}–${num(limits.humidityMax)} %RH`);
  setText('environmentStatus',status); setText('statusBadge',status);
  if ($('statusBadge')) $('statusBadge').className = `status-badge ${statusClass(status)}`;
  setText('statusDescription',status === 'SESUAI AMBANG' ? 'Kedua parameter berada dalam rentang yang saat ini diatur. Rentang perlu didukung acuan penelitian.' : 'Satu atau lebih parameter berada di luar rentang yang saat ini diatur. Periksa data dan konteks pengamatan.');
  setText('lastUpdated',`Pembaruan: ${dateTime(timestamp)}`);
  setText('monitorTimestamp',dateTime(timestamp));
  setText('dataSource','Blynk · V0, V1, V2, V3');
  updateRecommendations(temp,humidity); updateDIKW(temp,humidity);
}
function updateConnection(online, message = '', details = {}) {
  sensorState = online ? 'online' : details.api === true ? 'offline' : 'unknown';
  const label = online ? 'Online' : sensorState === 'offline' ? 'Offline' : 'Koneksi Bermasalah';
  const css = online ? 'online' : 'offline';
  setHTML('connectionStatus',`<i class="status-dot ${css}"></i> ${label}`);
  if ($('sidebarDot')) $('sidebarDot').className = `pulse-dot ${css}`;
  setText('sidebarConnection',label); setText('monitorConnection',label);
  setText('apiState',details.api === true ? 'Berhasil' : details.api === false ? 'Gagal' : 'Belum terverifikasi');
  setText('blynkState',details.blynk === true ? 'Terhubung' : details.blynk === false ? 'Tidak terhubung' : 'Belum terverifikasi');
  setText('espState',details.hardware === true ? 'Online' : details.hardware === false ? 'Offline' : 'Belum terverifikasi');
  setText('lastError',online ? (historySyncOK ? 'Tidak ada kesalahan' : 'Sensor online, riwayat belum tersinkronisasi') : message || 'Data terbaru belum tersedia');
  if (!online) markSensorUnavailable();
}
function markSensorUnavailable() {
  const label = sensorState === 'offline' ? 'OFFLINE' : sensorState === 'waiting' ? 'MENUNGGU DATA' : 'STATUS TIDAK DIKETAHUI';
  if (lastReading) {
    updateCurrentReading(lastReading.temp,lastReading.humidity,lastReading.timestamp);
    setText('tempStatus','Data terakhir'); setText('humidityStatus','Data terakhir');
    setText('monitorTempRange','Data terakhir - tidak real-time');
    setText('monitorHumidityRange','Data terakhir - tidak real-time');
    setText('lastUpdated','Pembaruan terakhir: '+dateTime(lastReading.timestamp));
    setText('dataSource',historySyncOK ? 'Blynk - data terakhir tersimpan' : 'Blynk - data terakhir / cache');
    setText('statusDescription','Data yang ditampilkan merupakan pembacaan terakhir, bukan kondisi real-time.');
    setText('dikwData',`Data terakhir: suhu ${num(lastReading.temp)}°C dan kelembapan ${num(lastReading.humidity)}%RH.`);
  } else {
    ['temperature','monitorTemp'].forEach(id=>setHTML(id,'--<small>°C</small>'));
    ['humidity','monitorHumidity'].forEach(id=>setHTML(id,'--<small>%</small>'));
    setText('tempStatus','Belum ada data tersimpan'); setText('humidityStatus','Belum ada data tersimpan');
    setText('lastUpdated','Belum ada pembaruan'); setText('monitorTimestamp','—');
    setText('monitorTempRange','Data belum tersedia'); setText('monitorHumidityRange','Data belum tersedia');
    setText('statusDescription','Belum ada data sensor tersimpan.');
    setText('dataSource','Belum ada data'); setText('dikwData','Belum ada data sensor tersimpan.');
  }
  setText('environmentStatus',label); setText('statusBadge',label);
  if ($('statusBadge')) $('statusBadge').className = 'status-badge alert';
  setText('recommendationTitle',sensorState === 'offline' ? 'Sistem sedang offline' : 'Periksa koneksi sistem monitoring');
  setText('recommendationText','Pulihkan koneksi untuk memperoleh pembacaan terbaru.');
  setHTML('recommendationList','<li>Periksa sumber daya ESP32.</li><li>Periksa koneksi WiFi dan Blynk.</li><li>Tunggu pembaruan data otomatis.</li>');
  setText('dikwInformation','Kondisi lingkungan saat ini belum dapat dipastikan.');
  setText('dikwWisdom','Tunggu data terbaru sebelum mengambil keputusan.');
}
function updateKPI() {
  const s = calculateStats();
  const ids = ['averageTemp','averageHumidity','compliance','violations','kpiAvgTemp','kpiMaxTemp','kpiMinTemp','kpiAvgHumidity','kpiCompliance','kpiViolations'];
  if (!s) { ids.forEach(id=>setText(id,'--')); return; }
  const values = {averageTemp:num(s.avgTemp),averageHumidity:num(s.avgHumidity),compliance:`${num(s.compliance)}%`,violations:String(s.violations),kpiAvgTemp:num(s.avgTemp),kpiMaxTemp:num(s.maxTemp),kpiMinTemp:num(s.minTemp),kpiAvgHumidity:num(s.avgHumidity),kpiCompliance:`${num(s.compliance)}%`,kpiViolations:String(s.violations)};
  Object.entries(values).forEach(([id,v])=>setText(id,v));
}
function updateHistory() {
  const suffix = historySyncOK ? ' rekaman' : ' rekaman - belum tersinkronisasi';
  setText('historyCount',historyData.length.toLocaleString('id-ID')+suffix);
  const body = $('historyBody'); if (!body) return;
  if (!historyData.length) { body.innerHTML = '<tr><td colspan="5" class="empty-cell">Belum ada rekaman sensor.</td></tr>'; return; }
  body.innerHTML = historyData.slice().reverse().slice(0,150).map((r,i)=>{
    const status = statusFor(r.temp,r.humidity);
    return `<tr><td>${i+1}</td><td>${dateTime(r.timestamp)}</td><td>${num(r.temp)}</td><td>${num(r.humidity)}</td><td><span class="tag ${status==='SESUAI AMBANG'?'good':'provisional'}">${status}</span></td></tr>`;
  }).join('');
}
function drawLineChart(canvasId,data,key,color,unit) {
  const canvas = $(canvasId); if (!canvas) return;
  const rect=canvas.getBoundingClientRect(), width=Math.max(280,rect.width||500), height=Math.max(160,rect.height||190), dpr=window.devicePixelRatio||1;
  canvas.width=Math.floor(width*dpr); canvas.height=Math.floor(height*dpr);
  const ctx=canvas.getContext('2d'); if (!ctx) return;
  ctx.scale(dpr,dpr); ctx.clearRect(0,0,width,height);
  const pad={l:42,r:14,t:14,b:31};
  const values=data.map(x=>Number(x[key])).filter(Number.isFinite);
  if (!values.length) {ctx.fillStyle='#8a9890';ctx.font='11px DM Sans';ctx.textAlign='center';ctx.fillText('Belum ada data untuk ditampilkan',width/2,height/2);return;}
  let min=Math.min(...values),max=Math.max(...values);
  if(min===max){min-=1;max+=1;}
  const range=max-min;min-=range*.15;max+=range*.15;
  const plotW=width-pad.l-pad.r,plotH=height-pad.t-pad.b;
  ctx.font='9px DM Sans';ctx.fillStyle='#8b9991';ctx.strokeStyle='#edf1ed';ctx.lineWidth=1;
  for(let i=0;i<=4;i++){
    const y=pad.t+plotH*i/4;ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(width-pad.r,y);ctx.stroke();
    ctx.textAlign='right';ctx.fillText((max-(max-min)*i/4).toFixed(1),pad.l-7,y+3);
  }
  const points=data.map((item,i)=>({x:pad.l+(data.length===1?plotW/2:i/(data.length-1)*plotW),y:pad.t+(max-Number(item[key]))/(max-min)*plotH,item}));
  ctx.strokeStyle=color;ctx.lineWidth=2.4;ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
  points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();
  points.forEach(p=>{ctx.beginPath();ctx.fillStyle=color;ctx.arc(p.x,p.y,2.8,0,Math.PI*2);ctx.fill();});
  ctx.fillStyle='#8b9991';ctx.textAlign='left';
  const first=points[0]?.item.timestamp,last=points.at(-1)?.item.timestamp;
  if(first)ctx.fillText(new Date(first).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}),pad.l,height-9);
  if(last){ctx.textAlign='right';ctx.fillText(new Date(last).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}),width-pad.r,height-9);}
}
function filteredHistory() {
  const period=$('chartPeriod')?.value||'24';
  if(period==='all')return historyData.slice(-500);
  const cutoff=Date.now()-Number(period)*60*60*1000;
  return historyData.filter(x=>Date.parse(x.timestamp)>=cutoff).slice(-500);
}
function renderCharts() {
  const data=filteredHistory();setText('chartRecordCount',`${data.length} data ditampilkan`);
  drawLineChart('dashboardTempChart',historyData.slice(-40),'temp','#c98250','°C');
  drawLineChart('dashboardHumidityChart',historyData.slice(-40),'humidity','#548fb5','%RH');
  drawLineChart('analyticsTempChart',data,'temp','#c98250','°C');
  drawLineChart('analyticsHumidityChart',data,'humidity','#548fb5','%RH');
}
function updateRecommendations(temp,humidity) {
  const issues=[];
  if(temp<limits.tempMin)issues.push(`Suhu ${num(temp)}°C berada di bawah batas minimum ${num(limits.tempMin)}°C.`);
  if(temp>limits.tempMax)issues.push(`Suhu ${num(temp)}°C berada di atas batas maksimum ${num(limits.tempMax)}°C.`);
  if(humidity<limits.humidityMin)issues.push(`Kelembapan ${num(humidity)}%RH berada di bawah batas minimum ${num(limits.humidityMin)}%RH.`);
  if(humidity>limits.humidityMax)issues.push(`Kelembapan ${num(humidity)}%RH berada di atas batas maksimum ${num(limits.humidityMax)}%RH.`);
  setText('recommendationTitle',issues.length?'Ada parameter di luar ambang':'Pembacaan berada dalam ambang yang diatur');
  setText('recommendationText',issues.length?'Tinjau kondisi pengukuran dan bandingkan dengan protokol atau acuan penelitian sebelum mengambil tindakan.':'Kedua parameter saat ini berada dalam rentang yang diatur. Lanjutkan pemantauan dan evaluasi secara berkala.');
  setHTML('recommendationList',(issues.length?issues:['Periksa secara berkala apakah posisi sensor tetap sesuai rancangan pengamatan.','Pastikan ambang yang digunakan telah didukung sumber ilmiah atau protokol laboratorium.']).map(x=>`<li>${x}</li>`).join(''));
}
function updateDIKW(temp,humidity) {
  const s=calculateStats();
  setText('dikwData',`Pembacaan terbaru: suhu ${num(temp)}°C dan kelembapan ${num(humidity)}%RH. Jumlah rekaman pengukuran: ${historyData.length}.`);
  setText('dikwInformation',`Suhu ${temp<limits.tempMin?'di bawah':temp>limits.tempMax?'di atas':'berada dalam'} rentang ${num(limits.tempMin)}–${num(limits.tempMax)}°C; kelembapan ${humidity<limits.humidityMin?'di bawah':humidity>limits.humidityMax?'di atas':'berada dalam'} rentang ${num(limits.humidityMin)}–${num(limits.humidityMax)}%RH.`);
  setText('dikwKnowledge',s?`Dari ${s.count} rekaman pengukuran, rata-rata suhu ${num(s.avgTemp)}°C dan rata-rata kelembapan ${num(s.avgHumidity)}%RH. ${s.violations} rekaman berada di luar salah satu ambang yang diatur.`:'Belum cukup data untuk mengamati pola.');
  setText('dikwWisdom',statusFor(temp,humidity)==='SESUAI AMBANG'?'Pertahankan pencatatan berkala, periksa konsistensi posisi sensor, dan evaluasi kesesuaian ambang terhadap protokol penelitian.':'Periksa kembali posisi dan kondisi sensor, validitas pembacaan, serta kondisi ruang. Tinjau protokol penelitian sebelum mengubah pengaturan lingkungan.');
}
function refreshHistoryViews(){updateKPI();updateHistory();renderCharts();}
async function fetchSensorData() {
  if(requestRunning)return;
  requestRunning=true;
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),8000);
  try {
    const response=await fetch(API_URL,{cache:'no-store',signal:controller.signal});
    const data=await response.json();
    // Riwayat dibaca sebelum memeriksa status sensor agar tetap muncul saat offline.
    historySyncOK=data.storageSynced===true&&Array.isArray(data.history);
    if(historySyncOK){
      historyData=normalizeHistory(data.history);
      lastReading=historyData.at(-1)||null;
      saveJSON(STORAGE.history,historyData);saveJSON(LAST_READING_KEY,lastReading);
    }
    refreshHistoryViews();
    if(response.ok&&data.sensorOnline===false){
      updateConnection(false,data.error||'ESP32 sedang offline',{api:true,blynk:true,hardware:data.hardwareOnline});return;
    }
    if(!response.ok||data.success!==true){
      updateConnection(false,data.error||'Endpoint API gagal',{api:false,hardware:data.hardwareOnline});return;
    }
    if(data.sensorOnline!==true){
      updateConnection(false,data.error||'Data sensor tidak terbaru',{api:true,blynk:true,hardware:data.hardwareOnline});return;
    }
    const temp=Number(data.temperature),humidity=Number(data.humidity),sampleTime=Date.parse(data.timestamp);
    const serverTime=Date.parse(data.receivedAt),age=(Number.isFinite(serverTime)?serverTime:Date.now())-sampleTime;
    if(data.temperature==null||data.humidity==null||data.temperature===''||data.humidity===''||!Number.isFinite(temp)||!Number.isFinite(humidity)||temp< -40||temp>80||humidity<0||humidity>100||!Number.isFinite(sampleTime)||age>DATA_TIMEOUT_MS||age< -5000||data.sequence==null||String(data.sequence).trim()===''){
      updateConnection(false,'Data sensor tidak valid atau tidak terbaru',{api:true,blynk:true,hardware:data.hardwareOnline});return;
    }
    const liveReading={timestamp:new Date(sampleTime).toISOString(),temp,humidity,sequence:String(data.sequence),latency:age};
    // Tidak menambahkan riwayat lokal mandiri. Cache hanya salinan dari server.
    if(!lastReading||Date.parse(liveReading.timestamp)>=Date.parse(lastReading.timestamp))lastReading=liveReading;
    saveJSON(LAST_READING_KEY,lastReading);
    updateConnection(true,'',{api:true,blynk:true,hardware:data.hardwareOnline});
    updateCurrentReading(lastReading.temp,lastReading.humidity,lastReading.timestamp);
  }catch(error){
    historySyncOK=false;updateHistory();console.error('Monitoring V6 error:',error);
    updateConnection(false,error.name==='AbortError'?'Waktu permintaan API habis':error.message,{api:false});
  }finally{clearTimeout(timeout);requestRunning=false;}
}
function setPage(page){
  document.querySelectorAll('.page').forEach(el=>el.classList.toggle('active',el.id===`page-${page}`));
  document.querySelectorAll('.nav-link').forEach(el=>el.classList.toggle('active',el.dataset.page===page));
  const active=document.querySelector(`.nav-link[data-page="${page}"]`);
  setText('topbarTitle',active?active.textContent.trim():'ORCHID MONITOR');
  $('sidebar')?.classList.remove('open');
  if(page==='analytics')renderCharts();if(page==='history')updateHistory();if(page==='kpi')fillLimitsForm();if(page==='profile')renderProfile();if(page==='validation')renderValidation();
  if(page==='dikw'&&lastReading)updateDIKW(lastReading.temp,lastReading.humidity);
  if(sensorState!=='online')markSensorUnavailable();
  history.replaceState(null,'',`#${page}`);
}
function fillLimitsForm(){['tempMin','tempMax','humidityMin','humidityMax'].forEach(id=>{if($(id))$(id).value=limits[id];});}
const PROFILE_FIELDS={researchTitle:'title',orchidType:'orchidType',researchLocation:'location',researchRoom:'room',researchStage:'stage',sampleId:'sampleId',researchDate:'date',researchNotes:'notes'};
function fillProfileForm(){Object.entries(PROFILE_FIELDS).forEach(([id,k])=>{if($(id))$(id).value=profile[k]||'';});}
function escapeHTML(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderProfile(){
  setText('profilePreviewTitle',profile.title||'Profil penelitian belum diisi');
  const items=[['Objek/spesies',profile.orchidType],['Lokasi',profile.location],['Ruang',profile.room],['Kondisi/tahap',profile.stage],['Identitas sampel',profile.sampleId],['Tanggal mulai',profile.date],['Keterangan',profile.notes]].filter(x=>x[1]);
  setHTML('profilePreview',items.length?items.map(([k,v])=>`<div class="profile-item"><small>${k}</small><strong>${escapeHTML(v)}</strong></div>`).join(''):'<p>Lengkapi formulir untuk menampilkan informasi penelitian.</p>');
}
function exportCSV(filename,headers,rows){
  const csv=[headers,...rows].map(row=>row.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');
  const blob=new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function renderValidation(){
  setHTML('validationBody',VALIDATION_DATA.map((r,i)=>`<tr><td>${i+1}</td><td>${r.time}</td><td>${num(r.temp)}</td><td>${num(r.in)}</td><td>${num(r.out)}</td><td>${num(r.rh,1)}</td><td>${num(r.refRh,0)}</td></tr>`).join(''));
  const mae=(key,ref)=>VALIDATION_DATA.reduce((a,r)=>a+Math.abs(r[key]-r[ref]),0)/VALIDATION_DATA.length;
  setText('maeIn',num(mae('temp','in'),2));setText('maeOut',num(mae('temp','out'),2));setText('maeRh',num(mae('rh','refRh'),2));
}
function applyReference(mode){
  referenceMode=mode;saveJSON(REFERENCE_KEY,mode);
  if(ENV_REFERENCES[mode])limits={...ENV_REFERENCES[mode]};
  saveJSON(STORAGE.limits,limits);fillLimitsForm();
  if($('referenceMode'))$('referenceMode').value=mode;
  ['tempMin','tempMax','humidityMin','humidityMax'].forEach(id=>{if($(id))$(id).readOnly=mode!=='custom';});
  if(mode==='field')setText('referenceDescription','Acuan pengamatan: 20 pembacaan DHT22 pada pukul 13.40–13.59 WIB. Suhu 24–25,1°C dan kelembapan 63,5–70,5% RH. Rentang ini menggambarkan kondisi terukur, bukan kondisi optimal pertumbuhan.');
  else if(mode==='literature')setHTML('referenceDescription','Acuan literatur: Harahap et al. (2026), aklimatisasi bibit Dendrobium. Suhu 23–27°C dan kelembapan 70–85% RH. <a href="https://doi.org/10.5614/joki.2026.18.2.1" target="_blank" rel="noopener noreferrer">Lihat jurnal ilmiah</a>.');
  else setText('referenceDescription','Ambang lingkungan ditentukan secara manual sesuai kebutuhan penelitian.');
  setText('limitsMessage','Perhitungan KPI mengikuti dasar acuan yang dipilih.');
  refreshHistoryViews();if(lastReading&&sensorState==='online')updateCurrentReading(lastReading.temp,lastReading.humidity,lastReading.timestamp);else markSensorUnavailable();
}
function initReference(){
  const form=$('limitsForm');if(!form)return;
  const panel=document.createElement('div');panel.style.marginBottom='20px';
  panel.innerHTML=`<label for="referenceMode"><strong>Dasar Acuan Lingkungan</strong></label><select id="referenceMode" style="width:100%;margin-top:10px;padding:12px;border:1px solid #dce5df;border-radius:10px;background:#f5f8f6;color:#173f35;"><option value="field">Pengamatan Lapangan</option><option value="literature">Literatur Ilmiah</option><option value="custom">Pengaturan Manual</option></select><p id="referenceDescription" style="font-size:13px;line-height:1.7;margin-top:12px;"></p>`;
  form.before(panel);
  $('referenceMode')?.addEventListener('change',()=>{applyReference($('referenceMode').value);showToast('Acuan lingkungan diperbarui.');});
  const tag=form.parentElement?.querySelector('.tag.provisional');if(tag){tag.textContent='Acuan lingkungan';tag.className='tag';}
  applyReference(referenceMode);
}
function on(id,event,fn){$(id)?.addEventListener(event,fn);}
function initEvents(){
  document.querySelectorAll('.nav-link').forEach(btn=>btn.addEventListener('click',()=>setPage(btn.dataset.page)));
  document.querySelectorAll('[data-go]').forEach(btn=>btn.addEventListener('click',()=>setPage(btn.dataset.go)));
  on('menuToggle','click',()=>$('sidebar')?.classList.toggle('open'));
  on('chartPeriod','change',renderCharts);
  on('limitsForm','submit',e=>{
    e.preventDefault();
    if(referenceMode==='custom'){
      const next={};for(const k of ['tempMin','tempMax','humidityMin','humidityMax']){if(!$(k)||$(k).value.trim()===''){showToast('Lengkapi semua batas ambang.');return;}next[k]=Number($(k).value);}
      if(!validLimits(next)){showToast('Periksa kembali batas minimum dan maksimum.');return;}limits=next;
    }
    applyReference(referenceMode);showToast('Ambang lingkungan berhasil disimpan pada browser ini.');
  });
  on('resetLimits','click',e=>{e.preventDefault();applyReference('literature');showToast('Acuan literatur dipulihkan.');});
  on('profileForm','submit',e=>{e.preventDefault();profile={};Object.entries(PROFILE_FIELDS).forEach(([id,k])=>{profile[k]=$(id)?.value.trim()||'';});saveJSON(STORAGE.profile,profile);renderProfile();showToast('Profil penelitian disimpan pada browser ini.');});
  on('resetProfile','click',e=>{e.preventDefault();if(!confirm('Kosongkan profil penelitian yang tersimpan di browser ini?'))return;profile={};saveJSON(STORAGE.profile,profile);fillProfileForm();renderProfile();showToast('Profil lokal dikosongkan.');});
  on('exportHistory','click',()=>{
    if(!historyData.length){showToast('Belum ada riwayat untuk diunduh.');return;}
    exportCSV('orchid-monitor-riwayat-v6.csv',['Waktu','Timestamp UTC','Sequence','Suhu (C)','Kelembapan (%RH)','Usia Data saat API (ms)','Status'],historyData.map(r=>[dateTime(r.timestamp),r.timestamp,r.sequence,r.temp,r.humidity,r.latency??'',statusFor(r.temp,r.humidity)]));
  });
  const clear=$('clearHistory');if(clear){clear.hidden=true;clear.disabled=true;clear.style.display='none';}
  on('exportValidation','click',()=>exportCSV('orchid-monitor-validasi-dht22-htc2.csv',['Waktu','DHT22 Suhu °C','HTC-2 IN °C','HTC-2 OUT °C','DHT22 RH %','HTC-2 RH %'],VALIDATION_DATA.map(r=>[r.time,r.temp,r.in,r.out,r.rh,r.refRh])));
  window.addEventListener('resize',()=>{clearTimeout(window._orchidResize);window._orchidResize=setTimeout(renderCharts,120);});
  window.addEventListener('hashchange',()=>{const page=location.hash.replace('#','');if($(`page-${page}`))setPage(page);});
}
function init(){
  setText('todayLabel',new Date().toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}));
  fillProfileForm();renderProfile();renderValidation();initReference();initEvents();refreshHistoryViews();
  const initialPage=location.hash.replace('#','');if(initialPage&&$(`page-${initialPage}`))setPage(initialPage);
  fetchSensorData();pollTimer=setInterval(fetchSensorData,POLL_INTERVAL_MS);
}
document.addEventListener('DOMContentLoaded',init);
