'use strict';

// ORCHID MONITOR — frontend dashboard.
// BLYNK_AUTH_TOKEN tetap berada di Netlify Function, tidak di file ini.
const API_URL = '/.netlify/functions/sensor';
const POLL_INTERVAL_MS = 5000;
const MAX_HISTORY = 2000;
const STORAGE = {
  history: 'orchidMonitorHistoryV2',
  limits: 'orchidMonitorLimitsV2',
  profile: 'orchidMonitorProfileV2'
};
const DEFAULT_LIMITS = { tempMin: 20, tempMax: 28, humidityMin: 50, humidityMax: 80 };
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

const $ = (id) => document.getElementById(id);
let limits = loadJSON(STORAGE.limits, DEFAULT_LIMITS);
let profile = loadJSON(STORAGE.profile, {});
let historyData = loadJSON(STORAGE.history, []);
let lastReading = null;
let lastErrorMessage = 'Tidak ada pesan';
let pollTimer = null;
let toastTimer = null;

function loadJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { console.warn('Tidak dapat menyimpan data lokal:', error); }
}
function num(value, digits = 1) {
  return Number(value).toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function dateTime(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium' });
}
function showToast(message) {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}
function statusFor(temp, humidity) {
  if (temp < limits.tempMin || temp > limits.tempMax || humidity < limits.humidityMin || humidity > limits.humidityMax) return 'PERLU PERHATIAN';
  return 'SESUAI AMBANG';
}
function statusClass(status) { return status === 'SESUAI AMBANG' ? 'good' : 'alert'; }
function updateConnection(online, message = '') {
  const pill = $('connectionStatus');
  const dot = pill?.querySelector('.status-dot');
  if (dot) dot.className = `status-dot ${online ? 'online' : 'offline'}`;
  if (pill) pill.innerHTML = `<i class="status-dot ${online ? 'online' : 'offline'}"></i> ${online ? 'Terhubung' : 'Tidak terhubung'}`;
  if ($('sidebarDot')) $('sidebarDot').className = `pulse-dot ${online ? 'online' : 'offline'}`;
  if ($('sidebarConnection')) $('sidebarConnection').textContent = online ? 'Sensor terhubung' : 'Koneksi terputus';
  if ($('monitorConnection')) $('monitorConnection').textContent = online ? 'Terhubung' : 'Tidak terhubung';
  if ($('apiState')) $('apiState').textContent = online ? 'Berhasil' : 'Gagal / menunggu';
  if ($('blynkState')) $('blynkState').textContent = online ? 'Data diterima' : 'Tidak ada respons';
  if ($('espState')) $('espState').textContent = online ? 'Data diterima melalui endpoint' : 'Belum ada data dari endpoint';
  if (message) lastErrorMessage = message;
  if ($('lastError')) $('lastError').textContent = online ? 'Tidak ada kesalahan' : lastErrorMessage;
}
function addReading(temp, humidity, timestamp) {
  const stamp = timestamp && !Number.isNaN(new Date(timestamp).getTime()) ? new Date(timestamp).toISOString() : new Date().toISOString();
  const entry = { timestamp: stamp, temp, humidity, status: statusFor(temp, humidity) };
  historyData.push(entry);
  if (historyData.length > MAX_HISTORY) historyData = historyData.slice(-MAX_HISTORY);
  saveJSON(STORAGE.history, historyData);
  lastReading = entry;
}
function calculateStats(data = historyData) {
  if (!data.length) return null;
  const temps = data.map(x => x.temp).filter(Number.isFinite);
  const rhs = data.map(x => x.humidity).filter(Number.isFinite);
  const compliant = data.filter(x => x.temp >= limits.tempMin && x.temp <= limits.tempMax && x.humidity >= limits.humidityMin && x.humidity <= limits.humidityMax).length;
  const avg = arr => arr.length ? arr.reduce((a,b)=>a+b,0)/arr.length : null;
  return {
    count: data.length,
    avgTemp: avg(temps), maxTemp: Math.max(...temps), minTemp: Math.min(...temps),
    avgHumidity: avg(rhs), maxHumidity: Math.max(...rhs), minHumidity: Math.min(...rhs),
    compliant, violations: data.length - compliant, compliance: data.length ? compliant / data.length * 100 : 0
  };
}
function updateCurrentReading(temp, humidity, timestamp) {
  const status = statusFor(temp, humidity);
  const stamp = timestamp || new Date().toISOString();
  $('temperature').innerHTML = `${num(temp)}<small>°C</small>`;
  $('humidity').innerHTML = `${num(humidity)}<small>%</small>`;
  $('monitorTemp').innerHTML = `${num(temp)}<small>°C</small>`;
  $('monitorHumidity').innerHTML = `${num(humidity)}<small>%</small>`;
  $('tempStatus').textContent = temp < limits.tempMin || temp > limits.tempMax ? 'Di luar ambang yang diatur' : 'Dalam ambang yang diatur';
  $('humidityStatus').textContent = humidity < limits.humidityMin || humidity > limits.humidityMax ? 'Di luar ambang yang diatur' : 'Dalam ambang yang diatur';
  $('monitorTempRange').textContent = `Ambang: ${num(limits.tempMin)}–${num(limits.tempMax)} °C`;
  $('monitorHumidityRange').textContent = `Ambang: ${num(limits.humidityMin)}–${num(limits.humidityMax)} %RH`;
  $('environmentStatus').textContent = status;
  $('statusDescription').textContent = status === 'SESUAI AMBANG'
    ? 'Kedua parameter berada dalam rentang yang saat ini diatur. Rentang perlu didukung acuan penelitian.'
    : 'Satu atau lebih parameter berada di luar rentang yang saat ini diatur. Periksa data dan konteks pengamatan.';
  $('statusBadge').textContent = status;
  $('statusBadge').className = `status-badge ${statusClass(status)}`;
  $('lastUpdated').textContent = `Pembaruan: ${dateTime(stamp)}`;
  $('monitorTimestamp').textContent = dateTime(stamp);
  $('dataSource').textContent = 'Blynk · V0 dan V1';
  updateRecommendations(temp, humidity);
  updateDIKW(temp, humidity);
}
function updateKPI() {
  const s = calculateStats();
  const ids = ['averageTemp','averageHumidity','compliance','violations','kpiAvgTemp','kpiMaxTemp','kpiMinTemp','kpiAvgHumidity','kpiCompliance','kpiViolations'];
  if (!s) {
    ids.forEach(id => { if ($(id)) $(id).textContent = '--'; });
    return;
  }
  const values = {
    averageTemp: num(s.avgTemp), averageHumidity: num(s.avgHumidity), compliance: `${num(s.compliance)}%`, violations: String(s.violations),
    kpiAvgTemp: num(s.avgTemp), kpiMaxTemp: num(s.maxTemp), kpiMinTemp: num(s.minTemp), kpiAvgHumidity: num(s.avgHumidity), kpiCompliance: `${num(s.compliance)}%`, kpiViolations: String(s.violations)
  };
  Object.entries(values).forEach(([id,value]) => { if ($(id)) $(id).textContent = value; });
}
function updateHistory() {
  const body = $('historyBody');
  if (!body) return;
  $('historyCount').textContent = `${historyData.length.toLocaleString('id-ID')} rekaman`;
  if (!historyData.length) {
    body.innerHTML = '<tr><td colspan="5" class="empty-cell">Belum ada rekaman sensor.</td></tr>';
    return;
  }
  body.innerHTML = historyData.slice().reverse().slice(0,150).map((r,i) => `<tr><td>${i+1}</td><td>${dateTime(r.timestamp)}</td><td>${num(r.temp)}</td><td>${num(r.humidity)}</td><td><span class="tag ${r.status === 'SESUAI AMBANG' ? 'good' : 'provisional'}">${r.status}</span></td></tr>`).join('');
}
function drawLineChart(canvasId, data, key, color, unit) {
  const canvas = $(canvasId);
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(280, rect.width || 500);
  const height = Math.max(160, rect.height || 190);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr,dpr);
  ctx.clearRect(0,0,width,height);
  const pad = { l:42, r:14, t:14, b:31 };
  const values = data.map(x => Number(x[key])).filter(Number.isFinite);
  if (!values.length) {
    ctx.fillStyle = '#8a9890'; ctx.font = '11px DM Sans'; ctx.textAlign = 'center';
    ctx.fillText('Belum ada data untuk ditampilkan', width/2, height/2);
    return;
  }
  let min = Math.min(...values), max = Math.max(...values);
  if (min === max) { min -= 1; max += 1; }
  const range = max - min;
  min -= range * .15; max += range * .15;
  const plotW = width-pad.l-pad.r, plotH = height-pad.t-pad.b;
  ctx.font = '9px DM Sans'; ctx.fillStyle = '#8b9991'; ctx.strokeStyle = '#edf1ed'; ctx.lineWidth = 1;
  for (let i=0;i<=4;i++) {
    const y = pad.t + plotH*i/4;
    ctx.beginPath(); ctx.moveTo(pad.l,y); ctx.lineTo(width-pad.r,y); ctx.stroke();
    const v = max - (max-min)*i/4;
    ctx.textAlign = 'right'; ctx.fillText(v.toFixed(1),pad.l-7,y+3);
  }
  const points = data.map((item,i) => ({
    x: pad.l + (data.length === 1 ? plotW/2 : i/(data.length-1)*plotW),
    y: pad.t + (max-Number(item[key]))/(max-min)*plotH,
    item
  }));
  ctx.strokeStyle = color; ctx.lineWidth = 2.4; ctx.lineJoin='round'; ctx.lineCap='round'; ctx.beginPath();
  points.forEach((p,i)=> i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y)); ctx.stroke();
  points.forEach(p=>{ctx.beginPath();ctx.fillStyle=color;ctx.arc(p.x,p.y,2.8,0,Math.PI*2);ctx.fill();});
  ctx.fillStyle='#8b9991'; ctx.textAlign='left';
  const first = points[0]?.item.timestamp; const last = points[points.length-1]?.item.timestamp;
  if(first) ctx.fillText(new Date(first).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}),pad.l,height-9);
  if(last) {ctx.textAlign='right';ctx.fillText(new Date(last).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'}),width-pad.r,height-9);}
}
function filteredHistory() {
  const period = $('chartPeriod')?.value || '24';
  if (period === 'all') return historyData.slice(-500);
  const cutoff = Date.now() - Number(period)*60*60*1000;
  return historyData.filter(x => new Date(x.timestamp).getTime() >= cutoff).slice(-500);
}
function renderCharts() {
  const data = filteredHistory();
  if ($('chartRecordCount')) $('chartRecordCount').textContent = `${data.length} data ditampilkan`;
  drawLineChart('dashboardTempChart',historyData.slice(-40),'temp','#c98250','°C');
  drawLineChart('dashboardHumidityChart',historyData.slice(-40),'humidity','#548fb5','%RH');
  drawLineChart('analyticsTempChart',data,'temp','#c98250','°C');
  drawLineChart('analyticsHumidityChart',data,'humidity','#548fb5','%RH');
}
function updateRecommendations(temp, humidity) {
  const issues = [];
  if (temp < limits.tempMin) issues.push(`Suhu ${num(temp)}°C berada di bawah batas minimum ${num(limits.tempMin)}°C.`);
  if (temp > limits.tempMax) issues.push(`Suhu ${num(temp)}°C berada di atas batas maksimum ${num(limits.tempMax)}°C.`);
  if (humidity < limits.humidityMin) issues.push(`Kelembapan ${num(humidity)}%RH berada di bawah batas minimum ${num(limits.humidityMin)}%RH.`);
  if (humidity > limits.humidityMax) issues.push(`Kelembapan ${num(humidity)}%RH berada di atas batas maksimum ${num(limits.humidityMax)}%RH.`);
  $('recommendationTitle').textContent = issues.length ? 'Ada parameter di luar ambang' : 'Pembacaan berada dalam ambang yang diatur';
  $('recommendationText').textContent = issues.length ? 'Tinjau kondisi pengukuran dan bandingkan dengan protokol atau acuan penelitian sebelum mengambil tindakan.' : 'Kedua parameter saat ini berada dalam rentang yang diatur. Lanjutkan pemantauan dan evaluasi secara berkala.';
  $('recommendationList').innerHTML = (issues.length ? issues : ['Periksa secara berkala apakah posisi sensor tetap sesuai rancangan pengamatan.','Pastikan ambang yang digunakan telah didukung sumber ilmiah atau protokol laboratorium.']).map(x=>`<li>${x}</li>`).join('');
}
function updateDIKW(temp, humidity) {
  const s = calculateStats();
  $('dikwData').textContent = `Pembacaan terbaru: suhu ${num(temp)}°C dan kelembapan ${num(humidity)}%RH. Jumlah rekaman lokal: ${historyData.length}.`;
  $('dikwInformation').textContent = `Suhu ${temp < limits.tempMin ? 'di bawah' : temp > limits.tempMax ? 'di atas' : 'berada dalam'} rentang ${num(limits.tempMin)}–${num(limits.tempMax)}°C; kelembapan ${humidity < limits.humidityMin ? 'di bawah' : humidity > limits.humidityMax ? 'di atas' : 'berada dalam'} rentang ${num(limits.humidityMin)}–${num(limits.humidityMax)}%RH.`;
  $('dikwKnowledge').textContent = s ? `Dari ${s.count} rekaman lokal, rata-rata suhu ${num(s.avgTemp)}°C dan rata-rata kelembapan ${num(s.avgHumidity)}%RH. ${s.violations} rekaman berada di luar salah satu ambang yang diatur.` : 'Belum cukup data untuk mengamati pola.';
  $('dikwWisdom').textContent = statusFor(temp,humidity) === 'SESUAI AMBANG' ? 'Pertahankan pencatatan berkala, periksa konsistensi posisi sensor, dan evaluasi kesesuaian ambang terhadap protokol penelitian.' : 'Periksa kembali posisi dan kondisi sensor, validitas pembacaan, serta kondisi ruang. Tinjau protokol penelitian sebelum mengubah pengaturan lingkungan.';
}
async function fetchSensorData() {
  try {
    const response = await fetch(API_URL,{cache:'no-store'});
    const data = await response.json().catch(()=>({}));
    if (data.sensorOnline === false) {
      updateConnection(false, 'ESP32 tidak terhubung ke Blynk');
      $('connectionStatus').textContent = 'Sensor offline';
      $('sidebarConnection').textContent = 'Sensor offline';
      $('monitorConnection').textContent = 'Sensor offline';
      return;
    }
    if (!response.ok || data.success === false) throw new Error(data.error || `Endpoint merespons dengan status ${response.status}`);
    const temp = Number(data.temperature), humidity = Number(data.humidity);
    if (!Number.isFinite(temp) || !Number.isFinite(humidity) || temp < -40 || temp > 80 || humidity < 0 || humidity > 100) throw new Error('Nilai sensor tidak valid atau di luar rentang teknis pemeriksaan.');
    updateConnection(true);
    addReading(temp,humidity,data.timestamp);
    updateCurrentReading(temp,humidity,data.timestamp);
    updateKPI(); updateHistory(); renderCharts();
  } catch (error) {
    console.error('Kesalahan mengambil data sensor:',error);
    updateConnection(false,error.message || 'Kesalahan tidak diketahui');
  }
}
function setPage(page) {
  document.querySelectorAll('.page').forEach(el=>el.classList.toggle('active',el.id===`page-${page}`));
  document.querySelectorAll('.nav-link').forEach(el=>el.classList.toggle('active',el.dataset.page===page));
  const active = document.querySelector(`.nav-link[data-page="${page}"]`);
  $('topbarTitle').textContent = active ? active.textContent.trim() : 'ORCHID MONITOR';
  $('sidebar').classList.remove('open');
  if (page === 'analytics') renderCharts();
  if (page === 'history') updateHistory();
  if (page === 'kpi') fillLimitsForm();
  if (page === 'profile') renderProfile();
  if (page === 'validation') renderValidation();
  if (page === 'dikw' && lastReading) updateDIKW(lastReading.temp,lastReading.humidity);
  history.replaceState(null,'',`#${page}`);
}
function fillLimitsForm() {
  ['tempMin','tempMax','humidityMin','humidityMax'].forEach(id=>{ if($(id)) $(id).value=limits[id]; });
}
function fillProfileForm() {
  const fields = {researchTitle:'title',orchidType:'orchidType',researchLocation:'location',researchRoom:'room',researchStage:'stage',sampleId:'sampleId',researchDate:'date',researchNotes:'notes'};
  Object.entries(fields).forEach(([id,key])=>{if($(id)) $(id).value=profile[key]||'';});
}
function renderProfile() {
  const title = profile.title || 'Profil penelitian belum diisi';
  $('profilePreviewTitle').textContent = title;
  const items = [ ['Objek/spesies',profile.orchidType],['Lokasi',profile.location],['Ruang',profile.room],['Kondisi/tahap',profile.stage],['Identitas sampel',profile.sampleId],['Tanggal mulai',profile.date],['Keterangan',profile.notes] ].filter(x=>x[1]);
  $('profilePreview').innerHTML = items.length ? items.map(([k,v])=>`<div class="profile-item"><small>${k}</small><strong>${escapeHTML(v)}</strong></div>`).join('') : '<p>Lengkapi formulir untuk menampilkan informasi penelitian.</p>';
}
function escapeHTML(value) { return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function exportCSV(filename, headers, rows) {
  const csv = [headers,...rows].map(row=>row.map(v=>`"${String(v ?? '').replace(/"/g,'""')}"`).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=filename; a.click(); URL.revokeObjectURL(url);
}
function renderValidation() {
  $('validationBody').innerHTML = VALIDATION_DATA.map((r,i)=>`<tr><td>${i+1}</td><td>${r.time}</td><td>${num(r.temp)}</td><td>${num(r.in)}</td><td>${num(r.out)}</td><td>${num(r.rh,0)}</td><td>${num(r.refRh,0)}</td></tr>`).join('');
  const mae = (key,ref) => VALIDATION_DATA.reduce((a,r)=>a+Math.abs(r[key]-r[ref]),0)/VALIDATION_DATA.length;
  $('maeIn').textContent = num(mae('temp','in'),2);
  $('maeOut').textContent = num(mae('temp','out'),2);
  $('maeRh').textContent = num(mae('rh','refRh'),2);
}
function initEvents() {
  document.querySelectorAll('.nav-link').forEach(btn=>btn.addEventListener('click',()=>setPage(btn.dataset.page)));
  document.querySelectorAll('[data-go]').forEach(btn=>btn.addEventListener('click',()=>setPage(btn.dataset.go)));
  $('menuToggle').addEventListener('click',()=>$('sidebar').classList.toggle('open'));
  $('chartPeriod').addEventListener('change',renderCharts);
  $('limitsForm').addEventListener('submit',e=>{
    e.preventDefault();
    const next={tempMin:Number($('tempMin').value),tempMax:Number($('tempMax').value),humidityMin:Number($('humidityMin').value),humidityMax:Number($('humidityMax').value)};
    if(!Object.values(next).every(Number.isFinite)||next.tempMin>=next.tempMax||next.humidityMin>=next.humidityMax){showToast('Periksa kembali batas minimum dan maksimum.');return;}
    limits=next;saveJSON(STORAGE.limits,limits);updateKPI();renderCharts();if(lastReading)updateCurrentReading(lastReading.temp,lastReading.humidity,lastReading.timestamp);showToast('Ambang lingkungan berhasil disimpan pada browser ini.');
  });
  $('resetLimits').addEventListener('click',()=>{limits={...DEFAULT_LIMITS};saveJSON(STORAGE.limits,limits);fillLimitsForm();updateKPI();if(lastReading)updateCurrentReading(lastReading.temp,lastReading.humidity,lastReading.timestamp);showToast('Nilai awal ambang dipulihkan.');});
  $('profileForm').addEventListener('submit',e=>{
    e.preventDefault();
    profile={title:$('researchTitle').value.trim(),orchidType:$('orchidType').value.trim(),location:$('researchLocation').value.trim(),room:$('researchRoom').value.trim(),stage:$('researchStage').value.trim(),sampleId:$('sampleId').value.trim(),date:$('researchDate').value,notes:$('researchNotes').value.trim()};
    saveJSON(STORAGE.profile,profile);renderProfile();showToast('Profil penelitian disimpan pada browser ini.');
  });
  $('resetProfile').addEventListener('click',()=>{if(!confirm('Kosongkan profil penelitian yang tersimpan di browser ini?'))return;profile={};saveJSON(STORAGE.profile,profile);fillProfileForm();renderProfile();showToast('Profil lokal dikosongkan.');});
  $('exportHistory').addEventListener('click',()=>{
    if(!historyData.length){showToast('Belum ada riwayat untuk diunduh.');return;}
    exportCSV('orchid-monitor-riwayat.csv',['Waktu','Suhu (°C)','Kelembapan (%RH)','Status'],historyData.map(r=>[dateTime(r.timestamp),r.temp,r.humidity,r.status]));
  });
  $('clearHistory').addEventListener('click',()=>{if(!confirm('Hapus seluruh riwayat lokal pada browser ini? Tindakan ini tidak dapat dibatalkan.'))return;historyData=[];saveJSON(STORAGE.history,historyData);updateKPI();updateHistory();renderCharts();showToast('Riwayat lokal berhasil dihapus.');});
  $('exportValidation').addEventListener('click',()=>exportCSV('orchid-monitor-validasi-dht22-htc2.csv',['Waktu','DHT22 Suhu °C','HTC-2 IN °C','HTC-2 OUT °C','DHT22 RH %','HTC-2 RH %'],VALIDATION_DATA.map(r=>[r.time,r.temp,r.in,r.out,r.rh,r.refRh])));
  window.addEventListener('resize',()=>{clearTimeout(window._orchidResize);window._orchidResize=setTimeout(renderCharts,120);});
  window.addEventListener('hashchange',()=>{const page=location.hash.replace('#','');if(document.getElementById(`page-${page}`))setPage(page);});
}
function init() {
  $('todayLabel').textContent = new Date().toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'});
  fillLimitsForm(); fillProfileForm(); renderProfile(); renderValidation(); updateKPI(); updateHistory(); initEvents();
  const initialPage=location.hash.replace('#','');
  if(initialPage && document.getElementById(`page-${initialPage}`))setPage(initialPage);
  fetchSensorData();
  pollTimer=setInterval(fetchSensorData,POLL_INTERVAL_MS);
}
document.addEventListener('DOMContentLoaded',init);

// ==================================================
// ORCHID MONITOR V3 - SYSTEM RELIABILITY UPDATE
// ==================================================

const DATA_TIMEOUT_MS = 15000;
let requestRunning = false;
let sensorState = 'waiting';
let connectionDetails = {};

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function updateConnection(online, message = '', details = {}) {
  connectionDetails = details;

  sensorState = online
    ? 'online'
    : details.api === true
      ? 'offline'
      : 'unknown';

  const label = online
    ? 'Online'
    : sensorState === 'offline'
      ? 'Sensor Offline'
      : 'Koneksi Bermasalah';

  const css = online ? 'online' : 'offline';

  if ($('connectionStatus')) {
    $('connectionStatus').innerHTML =
      `<i class="status-dot ${css}"></i> ${label}`;
  }

  if ($('sidebarDot')) {
    $('sidebarDot').className = `pulse-dot ${css}`;
  }

  setText('sidebarConnection', label);
  setText('monitorConnection', label);

  setText('apiState',
    details.api === true ? 'Berhasil' :
    details.api === false ? 'Gagal' : 'Belum terverifikasi'
  );

  setText('blynkState',
    details.blynk === true ? 'Terhubung' :
    details.blynk === false ? 'Tidak terhubung' :
    'Belum terverifikasi'
  );

  setText('espState',
    details.hardware === true ? 'Online' :
    details.hardware === false ? 'Offline' :
    'Belum terverifikasi'
  );

  lastErrorMessage = online
    ? 'Tidak ada kesalahan'
    : message || 'Data sensor belum tersedia';

  setText('lastError', lastErrorMessage);

  if (!online) markSensorUnavailable();
}

function markSensorUnavailable() {
  const label = sensorState === 'offline'
    ? 'SENSOR OFFLINE'
    : 'STATUS TIDAK DIKETAHUI';

  setText('environmentStatus', label);
  setText('statusBadge', label);

  if ($('statusBadge')) {
    $('statusBadge').className = 'status-badge alert';
  }

  setText('tempStatus', 'Tidak ada data terbaru');
  setText('humidityStatus', 'Tidak ada data terbaru');

  setText('statusDescription',
    'Data terbaru belum tersedia. Nilai sebelumnya bukan pembacaan real-time.'
  );

  setText('dataSource', 'Data tidak diperbarui');

  setText('recommendationTitle',
    'Periksa koneksi sistem monitoring'
  );

  setText('recommendationText',
    'Pastikan ESP32, sensor DHT22, WiFi, dan Blynk berfungsi dengan baik.'
  );

  if ($('recommendationList')) {
    $('recommendationList').innerHTML =
      '<li>Periksa sumber daya ESP32.</li>' +
      '<li>Periksa koneksi WiFi dan Blynk.</li>' +
      '<li>Tunggu sampai data terbaru diterima.</li>';
  }

  setText('dikwData',
    'Data sensor terbaru belum tersedia.'
  );

  setText('dikwInformation',
    'Kondisi lingkungan saat ini belum dapat dipastikan.'
  );

  setText('dikwWisdom',
    'Pulihkan koneksi sebelum mengambil keputusan berdasarkan data sensor.'
  );
}

function addReading(temp, humidity, timestamp, sequence, latency) {
  const stamp = new Date(timestamp).toISOString();

  const entry = {
    timestamp: stamp,
    temp,
    humidity,
    sequence: String(sequence),
    latency: Number.isFinite(latency) ? latency : null,
    status: statusFor(temp, humidity)
  };

  lastReading = entry;

  const duplicate = historyData.some(r =>
    r.timestamp === stamp
  );

  if (duplicate) return false;

  historyData.push(entry);

  if (historyData.length > MAX_HISTORY) {
    historyData = historyData.slice(-MAX_HISTORY);
  }

  saveJSON(STORAGE.history, historyData);
  return true;
}

async function fetchSensorData() {
  if (requestRunning) return;
  requestRunning = true;

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(), 8000
  );

  try {
    const response = await fetch(API_URL, {
      cache: 'no-store',
      signal: controller.signal
    });

    const data = await response.json();

    if (!response.ok || data.success === false) {
      updateConnection(
        false,
        data.error || 'Endpoint API gagal',
        {
          api: false,
          hardware: data.hardwareOnline
        }
      );
      return;
    }

    if (data.sensorOnline !== true) {
      updateConnection(
        false,
        data.error || 'Data sensor tidak terbaru',
        {
          api: true,
          blynk: true,
          hardware: data.hardwareOnline
        }
      );
      return;
    }

    const temp = Number(data.temperature);
    const humidity = Number(data.humidity);
    const sampleTime = Date.parse(data.timestamp);

    if (
      data.temperature == null ||
      data.humidity == null ||
      data.temperature === '' ||
      data.humidity === '' ||
      !Number.isFinite(temp) ||
      !Number.isFinite(humidity) ||
      temp < -40 || temp > 80 ||
      humidity < 0 || humidity > 100
    ) {
      updateConnection(false, 'Pembacaan sensor tidak valid', {
        api: true,
        blynk: true,
        hardware: data.hardwareOnline
      });
      return;
    }

    const serverTime = Date.parse(data.receivedAt);
    const referenceTime = Number.isFinite(serverTime)
      ? serverTime : Date.now();

    const age = referenceTime - sampleTime;

    if (
      !Number.isFinite(sampleTime) ||
      age > DATA_TIMEOUT_MS ||
      age < -5000
    ) {
      updateConnection(false, 'Timestamp tidak valid atau data sudah lama', {
        api: true,
        blynk: true,
        hardware: data.hardwareOnline
      });
      return;
    }

    if (
      data.sequence == null ||
      String(data.sequence).trim() === ''
    ) {
      updateConnection(false, 'Sequence belum tersedia', {
        api: true,
        blynk: true,
        hardware: data.hardwareOnline
      });
      return;
    }

    updateConnection(true, '', {
      api: true,
      blynk: true,
      hardware: data.hardwareOnline
    });

    addReading(
      temp,
      humidity,
      data.timestamp,
      data.sequence,
      age
    );

    updateCurrentReading(
      temp,
      humidity,
      data.timestamp
    );

    setText('dataSource', 'Blynk · V0, V1, V2, V3');

    updateKPI();
    updateHistory();
    renderCharts();

  } catch (error) {
    console.error('Monitoring error:', error);

    updateConnection(
      false,
      error.name === 'AbortError'
        ? 'Waktu permintaan API habis'
        : error.message,
      { api: false }
    );

  } finally {
    clearTimeout(timeout);
    requestRunning = false;
  }
}

function updateHistory() {
  const body = $('historyBody');
  if (!body) return;

  setText(
    'historyCount',
    `${historyData.length.toLocaleString('id-ID')} rekaman`
  );

  if (!historyData.length) {
    body.innerHTML =
      '<tr><td colspan="5" class="empty-cell">Belum ada rekaman sensor.</td></tr>';
    return;
  }

  body.innerHTML = historyData
    .slice()
    .reverse()
    .slice(0, 150)
    .map((r, i) => {
      const status = statusFor(r.temp, r.humidity);
      const css = status === 'SESUAI AMBANG'
        ? 'good' : 'provisional';

      return `<tr>
        <td>${i + 1}</td>
        <td>${dateTime(r.timestamp)}</td>
        <td>${num(r.temp)}</td>
        <td>${num(r.humidity)}</td>
        <td><span class="tag ${css}">${status}</span></td>
      </tr>`;
    }).join('');
}

function renderValidation() {
  $('validationBody').innerHTML = VALIDATION_DATA
    .map((r, i) => `<tr>
      <td>${i + 1}</td>
      <td>${r.time}</td>
      <td>${num(r.temp)}</td>
      <td>${num(r.in)}</td>
      <td>${num(r.out)}</td>
      <td>${num(r.rh, 1)}</td>
      <td>${num(r.refRh, 0)}</td>
    </tr>`).join('');

  const mae = (key, ref) =>
    VALIDATION_DATA.reduce(
      (a, r) => a + Math.abs(r[key] - r[ref]), 0
    ) / VALIDATION_DATA.length;

  setText('maeIn', num(mae('temp', 'in'), 2));
  setText('maeOut', num(mae('temp', 'out'), 2));
  setText('maeRh', num(mae('rh', 'refRh'), 2));
}

document.addEventListener('DOMContentLoaded', () => {

  ['limitsForm', 'resetLimits'].forEach(id => {
    const element = $(id);
    if (!element) return;

    element.addEventListener(
      id === 'limitsForm' ? 'submit' : 'click',
      () => {
        updateHistory();
        if (sensorState !== 'online') {
          markSensorUnavailable();
        }
      }
    );
  });

  document.querySelectorAll('.nav-link').forEach(btn => {
    btn.addEventListener('click', () => {
      if (sensorState !== 'online') {
        markSensorUnavailable();
      }
    });
  });

  const oldButton = $('exportHistory');

  if (oldButton) {
    const newButton = oldButton.cloneNode(true);
    oldButton.replaceWith(newButton);

    newButton.addEventListener('click', () => {
      if (!historyData.length) {
        showToast('Belum ada riwayat untuk diunduh.');
        return;
      }

      exportCSV(
        'orchid-monitor-riwayat-v3.csv',
        [
          'Waktu',
          'Timestamp UTC',
          'Sequence',
          'Suhu (C)',
          'Kelembapan (%RH)',
          'Usia Data saat API (ms)',
          'Status'
        ],
        historyData.map(r => [
          dateTime(r.timestamp),
          r.timestamp,
          r.sequence ?? '',
          r.temp,
          r.humidity,
          r.latency ?? '',
          statusFor(r.temp, r.humidity)
        ])
      );
    });
  }
});

// ==================================================
// ORCHID MONITOR V4 - LAST DATA RETENTION
// ==================================================

const LAST_READING_KEY = 'orchidMonitorLastReadingV4';

const previousAddReading = addReading;
const previousUpdateConnection = updateConnection;

addReading = function (
  temp, humidity, timestamp, sequence, latency
) {
  const result = previousAddReading(
    temp, humidity, timestamp, sequence, latency
  );

  saveJSON(LAST_READING_KEY, lastReading);
  return result;
};

updateConnection = function (
  online, message = '', details = {}
) {
  previousUpdateConnection(
    online, message, details
  );

  const label = online ? 'Online' : 'Offline';
  const css = online ? 'online' : 'offline';

  if ($('connectionStatus')) {
    $('connectionStatus').innerHTML =
      `<i class="status-dot ${css}"></i> ${label}`;
  }

  if ($('sidebarDot')) {
    $('sidebarDot').className = `pulse-dot ${css}`;
  }

  setText('sidebarConnection', label);
  setText('monitorConnection', label);
};

markSensorUnavailable = function () {

  if (!lastReading) {
    lastReading = loadJSON(
      LAST_READING_KEY, null
    ) || historyData[historyData.length - 1] || null;
  }

  if (
    lastReading &&
    Number.isFinite(lastReading.temp) &&
    Number.isFinite(lastReading.humidity) &&
    Number.isFinite(Date.parse(lastReading.timestamp))
  ) {
    updateCurrentReading(
      lastReading.temp,
      lastReading.humidity,
      lastReading.timestamp
    );

    setText('tempStatus', 'Data terakhir');
    setText('humidityStatus', 'Data terakhir');

    setText('monitorTempRange',
      'Data terakhir - tidak real-time');

    setText('monitorHumidityRange',
      'Data terakhir - tidak real-time');

    setText('lastUpdated',
      'Pembaruan terakhir: ' +
      dateTime(lastReading.timestamp));

    setText('monitorTimestamp',
      dateTime(lastReading.timestamp));

    setText('dataSource',
      'Blynk - data terakhir tersimpan');

    setText('statusDescription',
      'Sistem sedang offline. Data yang ditampilkan merupakan pembacaan terakhir, bukan kondisi real-time.');

    setText('dikwData',
      `Data terakhir: suhu ${num(lastReading.temp)}°C dan kelembapan ${num(lastReading.humidity)}%RH.`
    );

  } else {
    setText('tempStatus', 'Belum ada data tersimpan');
    setText('humidityStatus', 'Belum ada data tersimpan');
    setText('statusDescription',
      'Sistem offline dan belum memiliki data tersimpan.');
    setText('dataSource', 'Belum ada data');
    setText('dikwData', 'Belum ada data sensor tersimpan.');
  }

  setText('environmentStatus', 'OFFLINE');
  setText('statusBadge', 'OFFLINE');

  if ($('statusBadge')) {
    $('statusBadge').className = 'status-badge alert';
  }

  setText('recommendationTitle',
    'Sistem sedang offline');

  setText('recommendationText',
    'Pulihkan koneksi untuk memperoleh pembacaan terbaru.');

  if ($('recommendationList')) {
    $('recommendationList').innerHTML =
      '<li>Periksa sumber daya ESP32.</li>' +
      '<li>Periksa koneksi WiFi dan Blynk.</li>' +
      '<li>Tunggu pembaruan data otomatis.</li>';
  }

  setText('dikwInformation',
    'Kondisi lingkungan saat ini belum dapat dipastikan.');

  setText('dikwWisdom',
    'Tunggu data terbaru sebelum mengambil keputusan.');
};

// ==================================================
// ORCHID MONITOR V5 - ENVIRONMENTAL REFERENCES
// ==================================================

const REFERENCE_KEY = 'orchidMonitorReferenceV5';

const ENV_REFERENCES = {
  field: {
    tempMin: 24,
    tempMax: 25.1,
    humidityMin: 63.5,
    humidityMax: 70.5
  },
  literature: {
    tempMin: 23,
    tempMax: 27,
    humidityMin: 70,
    humidityMax: 85
  }
};

document.addEventListener('DOMContentLoaded', () => {

  const form = $('limitsForm');
  if (!form) return;

  const panel = document.createElement('div');

  panel.style.marginBottom = '20px';

  panel.innerHTML = `
    <label for="referenceMode">
      <strong>Dasar Acuan Lingkungan</strong>
    </label>

    <select id="referenceMode"
      style="width:100%;margin-top:10px;padding:12px;
      border:1px solid #dce5df;border-radius:10px;
      background:#f5f8f6;color:#173f35;">

      <option value="field">
        Pengamatan Lapangan
      </option>

      <option value="literature">
        Literatur Ilmiah
      </option>

      <option value="custom">
        Pengaturan Manual
      </option>

    </select>

    <p id="referenceDescription"
      style="font-size:13px;line-height:1.7;
      margin-top:12px;">
    </p>
  `;

  form.before(panel);

  const selector = $('referenceMode');

  const fields = [
    'tempMin',
    'tempMax',
    'humidityMin',
    'humidityMax'
  ];

  function applyReference(mode) {

    saveJSON(REFERENCE_KEY, mode);

    if (ENV_REFERENCES[mode]) {
      limits = { ...ENV_REFERENCES[mode] };
      saveJSON(STORAGE.limits, limits);
    }

    fillLimitsForm();

    fields.forEach(id => {
      $(id).readOnly = mode !== 'custom';
    });

    if (mode === 'field') {

      setText('referenceDescription',
        'Acuan pengamatan: 20 pembacaan DHT22 pada pukul 13.40–13.59 WIB. Suhu 24–25,1°C dan kelembapan 63,5–70,5% RH. Rentang ini menggambarkan kondisi terukur, bukan kondisi optimal pertumbuhan.'
      );

    } else if (mode === 'literature') {

      $('referenceDescription').innerHTML = `
        Acuan literatur: Harahap et al. (2026),
        aklimatisasi bibit Dendrobium.
        Suhu 23–27°C dan kelembapan 70–85% RH.
        <a href="https://doi.org/10.5614/joki.2026.18.2.1"
          target="_blank" rel="noopener noreferrer">
          Lihat jurnal ilmiah
        </a>.
      `;

    } else {

      setText('referenceDescription',
        'Ambang lingkungan ditentukan secara manual sesuai kebutuhan penelitian.'
      );

    }

    setText('limitsMessage',
      'Perhitungan KPI mengikuti dasar acuan yang dipilih.'
    );

    updateKPI();
    updateHistory();
    renderCharts();

    if (lastReading) {
      updateCurrentReading(
        lastReading.temp,
        lastReading.humidity,
        lastReading.timestamp
      );
    }

    if (sensorState !== 'online') {
      markSensorUnavailable();
    }
  }

  selector.value = loadJSON(
    REFERENCE_KEY, 'literature'
  );

  if (!['field', 'literature', 'custom']
    .includes(selector.value)) {
    selector.value = 'literature';
  }

  selector.addEventListener('change', () => {
    applyReference(selector.value);
    showToast('Acuan lingkungan diperbarui.');
  });

  form.addEventListener('submit', () => {
    applyReference(selector.value);
  });

  $('resetLimits').addEventListener('click', () => {
    selector.value = 'literature';
    applyReference('literature');
  });

  const oldTag = form.parentElement
    .querySelector('.tag.provisional');

  if (oldTag) {
    oldTag.textContent = 'Acuan lingkungan';
    oldTag.className = 'tag';
  }

  applyReference(selector.value);

});
