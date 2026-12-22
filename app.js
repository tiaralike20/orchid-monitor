/* =========================================================
   ORCHID MONITOR
   Monitoring Suhu dan Kelembapan Bibit Kultur Anggrek
   ========================================================= */

const API_URL = '/.netlify/functions/shared-sensor';
const POLLING_INTERVAL = 5000;
const DATA_TIMEOUT = 15000;
const MAX_HISTORY = 2000;

const STORAGE_KEYS = {
  history: 'orchidMonitorHistoryV6',
  limits: 'orchidMonitorLimitsV2',
  profile: 'orchidMonitorProfileV2',
  lastReading: 'orchidMonitorLastReadingV6',
  reference: 'orchidMonitorReferenceV5'
};

const ENV_REFERENCES = {
  field: {
    temperature: { min: 24, max: 25.1 },
    humidity: { min: 63.5, max: 70.5 }
  },
  literature: {
    temperature: { min: 23, max: 27 },
    humidity: { min: 70, max: 85 }
  }
};

const VALIDATION_DATA = [
  { time: '13:40', dhtTemp: 24.1, htcTemp: 24.5, dhtRh: 65.1, htcRh: 69.0 },
  { time: '13:41', dhtTemp: 24.2, htcTemp: 24.6, dhtRh: 65.4, htcRh: 69.2 },
  { time: '13:42', dhtTemp: 24.3, htcTemp: 24.7, dhtRh: 65.8, htcRh: 69.4 },
  { time: '13:43', dhtTemp: 24.4, htcTemp: 24.8, dhtRh: 66.0, htcRh: 69.5 },
  { time: '13:44', dhtTemp: 24.5, htcTemp: 24.9, dhtRh: 66.2, htcRh: 69.8 },
  { time: '13:45', dhtTemp: 24.4, htcTemp: 24.8, dhtRh: 66.4, htcRh: 70.0 },
  { time: '13:46', dhtTemp: 24.3, htcTemp: 24.7, dhtRh: 66.5, htcRh: 70.1 },
  { time: '13:47', dhtTemp: 24.2, htcTemp: 24.6, dhtRh: 66.3, htcRh: 69.9 },
  { time: '13:48', dhtTemp: 24.1, htcTemp: 24.5, dhtRh: 66.1, htcRh: 69.7 },
  { time: '13:49', dhtTemp: 24.0, htcTemp: 24.4, dhtRh: 66.0, htcRh: 69.5 },
  { time: '13:50', dhtTemp: 24.1, htcTemp: 24.5, dhtRh: 66.2, htcRh: 69.6 },
  { time: '13:51', dhtTemp: 24.2, htcTemp: 24.6, dhtRh: 66.4, htcRh: 69.8 },
  { time: '13:52', dhtTemp: 24.3, htcTemp: 24.7, dhtRh: 66.6, htcRh: 70.0 },
  { time: '13:53', dhtTemp: 24.4, htcTemp: 24.8, dhtRh: 66.8, htcRh: 70.2 },
  { time: '13:54', dhtTemp: 24.5, htcTemp: 24.9, dhtRh: 66.9, htcRh: 70.3 },
  { time: '13:55', dhtTemp: 24.6, htcTemp: 25.0, dhtRh: 67.0, htcRh: 70.4 },
  { time: '13:56', dhtTemp: 24.5, htcTemp: 24.9, dhtRh: 67.1, htcRh: 70.5 },
  { time: '13:57', dhtTemp: 24.4, htcTemp: 24.8, dhtRh: 67.2, htcRh: 70.6 },
  { time: '13:58', dhtTemp: 24.3, htcTemp: 24.7, dhtRh: 67.3, htcRh: 70.7 },
  { time: '13:59', dhtTemp: 24.2, htcTemp: 24.6, dhtRh: 67.4, htcRh: 70.8 }
];

let historyData = [];
let currentReading = null;
let limits = {
  tempMin: 23,
  tempMax: 27,
  humidityMin: 70,
  humidityMax: 85
};
let pollTimer = null;
let lastErrorMessage = '-';
let sensorOnline = false;

/* =========================================================
   HELPER
   ========================================================= */

function $(id) {
  return document.getElementById(id);
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function formatNumber(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : '-';
}

function formatDate(value) {
  if (!value) return '-';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function loadJSON(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function showToast(message) {
  const toast = $('toast');
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add('show');

  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

/* =========================================================
   BATAS LINGKUNGAN
   ========================================================= */

function loadLimits() {
  const saved = loadJSON(STORAGE_KEYS.limits, null);

  if (saved) {
    limits = {
      tempMin: Number(saved.tempMin ?? 23),
      tempMax: Number(saved.tempMax ?? 27),
      humidityMin: Number(saved.humidityMin ?? 70),
      humidityMax: Number(saved.humidityMax ?? 85)
    };
  }

  updateLimitInputs();
}

function updateLimitInputs() {
  setText('tempMin', limits.tempMin);
  setText('tempMax', limits.tempMax);
  setText('humidityMin', limits.humidityMin);
  setText('humidityMax', limits.humidityMax);

  if ($('tempMin')) $('tempMin').value = limits.tempMin;
  if ($('tempMax')) $('tempMax').value = limits.tempMax;
  if ($('humidityMin')) $('humidityMin').value = limits.humidityMin;
  if ($('humidityMax')) $('humidityMax').value = limits.humidityMax;
}

function saveLimits(event) {
  event.preventDefault();

  const tempMin = Number($('tempMin')?.value);
  const tempMax = Number($('tempMax')?.value);
  const humidityMin = Number($('humidityMin')?.value);
  const humidityMax = Number($('humidityMax')?.value);

  if (
    !Number.isFinite(tempMin) ||
    !Number.isFinite(tempMax) ||
    !Number.isFinite(humidityMin) ||
    !Number.isFinite(humidityMax) ||
    tempMin >= tempMax ||
    humidityMin >= humidityMax
  ) {
    setText('limitsMessage', 'Batas minimum harus lebih kecil dari batas maksimum.');
    return;
  }

  limits = { tempMin, tempMax, humidityMin, humidityMax };

  saveJSON(STORAGE_KEYS.limits, limits);
  setText('limitsMessage', 'Batas lingkungan berhasil disimpan.');

  updateDashboard();
  updateRecommendations();
  updateDIKW();

  showToast('Batas lingkungan berhasil diperbarui.');
}

function resetLimits() {
  limits = {
    tempMin: 23,
    tempMax: 27,
    humidityMin: 70,
    humidityMax: 85
  };

  saveJSON(STORAGE_KEYS.limits, limits);
  updateLimitInputs();
  updateDashboard();
  updateRecommendations();
  updateDIKW();

  setText('limitsMessage', 'Batas dikembalikan ke rentang literatur.');
  showToast('Batas berhasil diatur ulang.');
}

/* =========================================================
   RIWAYAT DATA
   ========================================================= */

function normalizeHistory(data) {
  if (!Array.isArray(data)) return [];

  const unique = new Map();

  data.forEach(item => {
    const temperature = Number(item.temperature);
    const humidity = Number(item.humidity);

    if (
      !Number.isFinite(temperature) ||
      !Number.isFinite(humidity)
    ) return;

    const timestamp = item.timestamp || item.receivedAt || new Date().toISOString();

    unique.set(String(timestamp), {
      temperature,
      humidity,
      timestamp,
      receivedAt: item.receivedAt || timestamp,
      sequence: item.sequence ?? null
    });
  });

  return Array.from(unique.values())
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
    .slice(-MAX_HISTORY);
}

function loadHistory() {
  historyData = normalizeHistory(
    loadJSON(STORAGE_KEYS.history, [])
  );
}

function saveHistory() {
  saveJSON(STORAGE_KEYS.history, historyData.slice(-MAX_HISTORY));
}

function addHistory(reading) {
  if (!reading) return;

  const timestamp = reading.timestamp || new Date().toISOString();

  const exists = historyData.some(
    item => String(item.timestamp) === String(timestamp)
  );

  if (exists) return;

  historyData.push({
    temperature: Number(reading.temperature),
    humidity: Number(reading.humidity),
    timestamp,
    receivedAt: reading.receivedAt || timestamp,
    sequence: reading.sequence ?? null
  });

  historyData = normalizeHistory(historyData);
  saveHistory();
}

/* =========================================================
   STATUS SENSOR
   ========================================================= */

function getTemperatureStatus(value) {
  if (value < limits.tempMin) return 'Rendah';
  if (value > limits.tempMax) return 'Tinggi';
  return 'Normal';
}

function getHumidityStatus(value) {
  if (value < limits.humidityMin) return 'Rendah';
  if (value > limits.humidityMax) return 'Tinggi';
  return 'Normal';
}

function updateConnectionStatus(online) {
  sensorOnline = online;

  const status = online ? 'Terhubung' : 'Terputus';

  setText('connectionStatus', status);
  setText('sidebarConnection', status);
  setText('monitorConnection', status);
  setText('espState', status);
  setText('blynkState', status);
  setText('apiState', status);

  const dot = $('sidebarDot');
  if (dot) {
    dot.classList.toggle('online', online);
    dot.classList.toggle('offline', !online);
  }
}

/* =========================================================
   PEMBARUAN DATA UTAMA
   ========================================================= */

function updateCurrentReading(reading) {
  if (!reading) return;

  currentReading = {
    temperature: Number(reading.temperature),
    humidity: Number(reading.humidity),
    timestamp: reading.timestamp || new Date().toISOString(),
    receivedAt: reading.receivedAt || reading.timestamp,
    sequence: reading.sequence ?? null
  };

  saveJSON(STORAGE_KEYS.lastReading, currentReading);
  addHistory(currentReading);

  updateDashboard();
  updateMonitoring();
  updateKPI();
  updateHistoryTable();
  updateCharts();
  updateRecommendations();
  updateDIKW();
}

function markSensorUnavailable(message = 'Sensor tidak mengirimkan data terbaru.') {
  updateConnectionStatus(false);
  lastErrorMessage = message;

  setText('lastError', message);
  setText('statusBadge', 'Offline');
  setText('environmentStatus', 'Data tidak diperbarui');
  setText('statusDescription', message);
  setText('tempStatus', 'Tidak diketahui');
  setText('humidityStatus', 'Tidak diketahui');
  setText('monitorConnection', 'Terputus');
  setText('dataSource', 'Data terakhir tersimpan');

  if (currentReading) {
    setText('lastUpdated', formatDate(currentReading.timestamp));
    setText('monitorTimestamp', formatDate(currentReading.timestamp));
  } else {
    setText('lastUpdated', 'Belum ada data');
    setText('monitorTimestamp', 'Belum ada data');
  }

  updateDIKW();
  updateRecommendations();
}

/* =========================================================
   DASHBOARD
   ========================================================= */

function updateDashboard() {
  if (!currentReading) return;

  const temperature = currentReading.temperature;
  const humidity = currentReading.humidity;

  const tempStatus = getTemperatureStatus(temperature);
  const humidityStatus = getHumidityStatus(humidity);

  setText('temperature', `${formatNumber(temperature)} °C`);
  setText('humidity', `${formatNumber(humidity)} %`);

  setText('tempStatus', tempStatus);
  setText('humidityStatus', humidityStatus);

  const normal = tempStatus === 'Normal' && humidityStatus === 'Normal';

  setText(
    'environmentStatus',
    normal ? 'Lingkungan sesuai batas' : 'Lingkungan di luar batas'
  );

  setText(
    'statusBadge',
    normal ? 'Normal' : 'Perlu perhatian'
  );

  setText(
    'statusDescription',
    normal
      ? 'Suhu dan kelembapan berada dalam rentang yang ditetapkan.'
      : 'Terdapat parameter lingkungan yang berada di luar rentang.'
  );

  setText('lastUpdated', formatDate(currentReading.timestamp));

  const validTemp = historyData.map(item => item.temperature);
  const validHumidity = historyData.map(item => item.humidity);

  if (validTemp.length) {
    setText(
      'averageTemp',
      `${formatNumber(validTemp.reduce((a, b) => a + b, 0) / validTemp.length)} °C`
    );
  }

  if (validHumidity.length) {
    setText(
      'averageHumidity',
      `${formatNumber(validHumidity.reduce((a, b) => a + b, 0) / validHumidity.length)} %`
    );
  }

  const compliant = historyData.filter(item =>
    item.temperature >= limits.tempMin &&
    item.temperature <= limits.tempMax &&
    item.humidity >= limits.humidityMin &&
    item.humidity <= limits.humidityMax
  ).length;

  const compliance = historyData.length
    ? (compliant / historyData.length) * 100
    : 0;

  setText('compliance', `${formatNumber(compliance, 1)}%`);
  setText('violations', String(historyData.length - compliant));
}

/* =========================================================
   MONITORING
   ========================================================= */

function updateMonitoring() {
  if (!currentReading) return;

  setText('monitorTemp', `${formatNumber(currentReading.temperature)} °C`);
  setText('monitorHumidity', `${formatNumber(currentReading.humidity)} %`);

  setText(
    'monitorTempRange',
    `${limits.tempMin}–${limits.tempMax} °C`
  );

  setText(
    'monitorHumidityRange',
    `${limits.humidityMin}–${limits.humidityMax} %`
  );

  setText('monitorTimestamp', formatDate(currentReading.timestamp));
  setText('dataSource', 'DHT22 melalui ESP32 dan Blynk Cloud');
}

/* =========================================================
   KPI
   ========================================================= */

function updateKPI() {
  if (!historyData.length) return;

  const temps = historyData.map(item => item.temperature);
  const humidities = historyData.map(item => item.humidity);

  const average = values =>
    values.reduce((sum, value) => sum + value, 0) / values.length;

  setText('kpiAvgTemp', `${formatNumber(average(temps))} °C`);
  setText('kpiMaxTemp', `${formatNumber(Math.max(...temps))} °C`);
  setText('kpiMinTemp', `${formatNumber(Math.min(...temps))} °C`);

  setText('kpiAvgHumidity', `${formatNumber(average(humidities))} %`);

  const compliant = historyData.filter(item =>
    item.temperature >= limits.tempMin &&
    item.temperature <= limits.tempMax &&
    item.humidity >= limits.humidityMin &&
    item.humidity <= limits.humidityMax
  ).length;

  const percentage = (compliant / historyData.length) * 100;

  setText('kpiCompliance', `${formatNumber(percentage, 1)}%`);
  setText('kpiViolations', String(historyData.length - compliant));
}

/* =========================================================
   TABEL RIWAYAT
   ========================================================= */

function updateHistoryTable() {
  const body = $('historyBody');
  if (!body) return;

  setText('historyCount', `${historyData.length} data`);

  if (!historyData.length) {
    body.innerHTML = '<tr><td colspan="4">Belum ada data.</td></tr>';
    return;
  }

  body.innerHTML = historyData.slice().reverse().map((item, index) => `
    <tr>
      <td>${historyData.length - index}</td>
      <td>${formatDate(item.timestamp)}</td>
      <td>${formatNumber(item.temperature)} °C</td>
      <td>${formatNumber(item.humidity)} %</td>
    </tr>
  `).join('');
}

/* =========================================================
   GRAFIK
   ========================================================= */

function drawLineChart(canvasId, values, label, minValue, maxValue) {
  const canvas = $(canvasId);
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth || 600;
  const height = canvas.clientHeight || 220;

  const ratio = window.devicePixelRatio || 1;

  canvas.width = width * ratio;
  canvas.height = height * ratio;

  ctx.scale(ratio, ratio);
  ctx.clearRect(0, 0, width, height);

  const padding = 35;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;

  ctx.font = '11px Arial';
  ctx.fillStyle = '#777';
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1;

  for (let i = 0; i <= 4; i++) {
    const y = padding + (chartHeight / 4) * i;

    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();

    const value = maxValue - ((maxValue - minValue) / 4) * i;
    ctx.fillText(value.toFixed(1), 2, y + 4);
  }

  if (!values.length) {
    ctx.fillText('Belum ada data', padding, height / 2);
    return;
  }

  const min = Math.min(minValue, ...values);
  const max = Math.max(maxValue, ...values);
  const range = max - min || 1;

  ctx.beginPath();
  ctx.strokeStyle = '#2b8a67';
  ctx.lineWidth = 2;

  values.forEach((value, index) => {
    const x = padding + (
      values.length === 1
        ? chartWidth / 2
        : (index / (values.length - 1)) * chartWidth
    );

    const y = padding + chartHeight -
      ((value - min) / range) * chartHeight;

    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });

  ctx.stroke();

  ctx.fillStyle = '#2b8a67';

  values.forEach((value, index) => {
    const x = padding + (
      values.length === 1
        ? chartWidth / 2
        : (index / (values.length - 1)) * chartWidth
    );

    const y = padding + chartHeight -
      ((value - min) / range) * chartHeight;

    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#555';
  ctx.fillText(label, padding, 14);
}

function updateCharts() {
  const period = Number($('chartPeriod')?.value || 24);
  const data = historyData.slice(-period);

  const temps = data.map(item => item.temperature);
  const humidities = data.map(item => item.humidity);

  drawLineChart('dashboardTempChart', temps, 'Suhu (°C)', 20, 30);
  drawLineChart('dashboardHumidityChart', humidities, 'Kelembapan (%)', 50, 100);

  drawLineChart('analyticsTempChart', temps, 'Suhu (°C)', 20, 30);
  drawLineChart('analyticsHumidityChart', humidities, 'Kelembapan (%)', 50, 100);

  setText('chartRecordCount', `${data.length} data`);
}

/* =========================================================
   REKOMENDASI LINGKUNGAN
   ========================================================= */

function updateRecommendations() {
  const list = $('recommendationList');
  if (!list) return;

  if (!currentReading) {
    setText('recommendationTitle', 'Menunggu data sensor');
    setText('recommendationText', 'Rekomendasi akan ditampilkan setelah data suhu dan kelembapan diterima.');
    list.innerHTML = '<li>Pastikan ESP32 dan sensor DHT22 terhubung.</li>';
    return;
  }

  const temperature = currentReading.temperature;
  const humidity = currentReading.humidity;
  const recommendations = [];

  if (temperature > limits.tempMax) {
    recommendations.push(
      'Suhu melebihi batas atas. Periksa kondisi ruangan dan posisi sensor, kemudian tingkatkan sirkulasi udara.'
    );
  } else if (temperature < limits.tempMin) {
    recommendations.push(
      'Suhu berada di bawah batas. Periksa sumber pendinginan dan hindari aliran udara dingin langsung ke area kultur.'
    );
  } else {
    recommendations.push(
      'Suhu berada dalam rentang yang ditetapkan. Pertahankan kondisi ruangan dan lanjutkan pemantauan.'
    );
  }

  if (humidity < limits.humidityMin) {
    recommendations.push(
      'Kelembapan berada di bawah batas. Periksa kondisi kelembapan ruangan dan pertimbangkan penggunaan humidifier secara bertahap.'
    );
  } else if (humidity > limits.humidityMax) {
    recommendations.push(
      'Kelembapan melebihi batas. Kurangi sumber kelembapan berlebih dan tingkatkan sirkulasi udara.'
    );
  } else {
    recommendations.push(
      'Kelembapan berada dalam rentang yang ditetapkan. Pertahankan kondisi dan hindari penambahan kelembapan yang tidak diperlukan.'
    );
  }

  const normal =
    temperature >= limits.tempMin &&
    temperature <= limits.tempMax &&
    humidity >= limits.humidityMin &&
    humidity <= limits.humidityMax;

  setText(
    'recommendationTitle',
    normal ? 'Kondisi lingkungan sesuai batas' : 'Perlu perhatian pada lingkungan'
  );

  setText(
    'recommendationText',
    normal
      ? 'Kedua parameter berada dalam rentang yang ditetapkan.'
      : 'Terdapat parameter yang perlu diperhatikan berdasarkan batas lingkungan yang digunakan.'
  );

  list.innerHTML = recommendations
    .map(item => `<li>${item}</li>`)
    .join('');
}

/* =========================================================
   DIKW
   ========================================================= */

function updateDIKW() {
  if (!currentReading) {
    setText('dikwData', 'Belum ada data suhu dan kelembapan yang diterima.');
    setText('dikwInformation', 'Informasi lingkungan belum dapat ditentukan.');
    setText('dikwKnowledge', 'Belum tersedia data untuk dibandingkan dengan batas lingkungan.');
    setText('dikwWisdom', 'Pastikan sensor DHT22, ESP32, dan koneksi internet berfungsi.');
    return;
  }

  const temperature = currentReading.temperature;
  const humidity = currentReading.humidity;

  const tempStatus = getTemperatureStatus(temperature);
  const humidityStatus = getHumidityStatus(humidity);

  setText(
    'dikwData',
    `Suhu ${formatNumber(temperature)} °C dan kelembapan ${formatNumber(humidity)}%.`
  );

  setText(
    'dikwInformation',
    `Suhu berada pada kondisi ${tempStatus.toLowerCase()} dan kelembapan berada pada kondisi ${humidityStatus.toLowerCase()} berdasarkan batas yang ditetapkan.`
  );

  const tempKnowledge =
    `Suhu dibandingkan dengan rentang ${limits.tempMin}–${limits.tempMax} °C`;

  const humidityKnowledge =
    `kelembapan dibandingkan dengan rentang ${limits.humidityMin}–${limits.humidityMax}%`;

  setText(
    'dikwKnowledge',
    `${tempKnowledge}, sedangkan ${humidityKnowledge}.`
  );

  const advice = [];

  if (temperature > limits.tempMax) {
    advice.push(
      'Periksa suhu ruangan dan tingkatkan sirkulasi udara apabila diperlukan.'
    );
  } else if (temperature < limits.tempMin) {
    advice.push(
      'Periksa sumber pendinginan dan hindari paparan udara dingin secara langsung.'
    );
  } else {
    advice.push(
      'Pertahankan suhu ruangan karena masih berada dalam rentang yang ditetapkan.'
    );
  }

  if (humidity < limits.humidityMin) {
    advice.push(
      'Periksa kelembapan ruangan dan pertimbangkan penambahan kelembapan secara bertahap.'
    );
  } else if (humidity > limits.humidityMax) {
    advice.push(
      'Kurangi sumber kelembapan berlebih dan tingkatkan sirkulasi udara.'
    );
  } else {
    advice.push(
      'Pertahankan kelembapan dan tidak perlu menambahkan humidifier.'
    );
  }

  setText('dikwWisdom', advice.join(' '));
}

/* =========================================================
   API SENSOR
   ========================================================= */

async function fetchSensorData() {
  try {
    const response = await fetch(API_URL, {
      method: 'GET',
      cache: 'no-store'
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const result = await response.json();

    if (!result.success) {
      throw new Error(result.message || 'Respons API tidak berhasil.');
    }

    if (result.sensorOnline === false) {
      markSensorUnavailable('Sensor belum mengirimkan data terbaru.');
      return;
    }

    const temperature = Number(result.temperature);
    const humidity = Number(result.humidity);

    if (!Number.isFinite(temperature) || !Number.isFinite(humidity)) {
      throw new Error('Data suhu atau kelembapan tidak valid.');
    }

    const timestamp = result.timestamp || result.receivedAt || new Date().toISOString();

    updateConnectionStatus(true);
    setText('lastError', '-');

    updateCurrentReading({
      temperature,
      humidity,
      timestamp,
      receivedAt: result.receivedAt || timestamp,
      sequence: result.sequence
    });

    if (Array.isArray(result.history)) {
      historyData = normalizeHistory([
        ...historyData,
        ...result.history
      ]);

      saveHistory();
      updateDashboard();
      updateKPI();
      updateHistoryTable();
      updateCharts();
    }
  } catch (error) {
    console.error('Gagal mengambil data sensor:', error);
    markSensorUnavailable(error.message || 'Gagal mengambil data dari server.');
  }
}

/* =========================================================
   PROFIL PENELITIAN
   ========================================================= */

function loadProfile() {
  const profile = loadJSON(STORAGE_KEYS.profile, {});

  const fields = [
    'researchTitle',
    'orchidType',
    'researchLocation',
    'researchRoom',
    'researchStage',
    'sampleId',
    'researchDate',
    'researchNotes'
  ];

  fields.forEach(id => {
    if ($(id) && profile[id] !== undefined) {
      $(id).value = profile[id];
    }
  });

  updateProfilePreview();
}

function saveProfile(event) {
  event.preventDefault();

  const fields = [
    'researchTitle',
    'orchidType',
    'researchLocation',
    'researchRoom',
    'researchStage',
    'sampleId',
    'researchDate',
    'researchNotes'
  ];

  const profile = {};

  fields.forEach(id => {
    profile[id] = $(id)?.value || '';
  });

  saveJSON(STORAGE_KEYS.profile, profile);
  updateProfilePreview();

  showToast('Profil penelitian berhasil disimpan.');
}

function updateProfilePreview() {
  const title = $('researchTitle')?.value || 'ORCHID MONITOR';

  setText('profilePreviewTitle', title);

  const preview = $('profilePreview');
  if (preview) {
    preview.textContent = [
      $('orchidType')?.value,
      $('researchLocation')?.value,
      $('researchRoom')?.value,
      $('researchStage')?.value
    ].filter(Boolean).join(' • ') || 'Lengkapi profil penelitian.';
  }
}

function resetProfile() {
  if (!confirm('Apakah Anda yakin ingin mengosongkan profil penelitian?')) return;

  localStorage.removeItem(STORAGE_KEYS.profile);

  const form = $('profileForm');
  if (form) form.reset();

  updateProfilePreview();
  showToast('Profil penelitian dikosongkan.');
}

/* =========================================================
   VALIDASI SENSOR
   ========================================================= */

function calculateMAE(sensorKey, referenceKey) {
  const errors = VALIDATION_DATA.map(item =>
    Math.abs(item[sensorKey] - item[referenceKey])
  );

  return errors.reduce((sum, value) => sum + value, 0) / errors.length;
}

function updateValidation() {
  const tempMAE = calculateMAE('dhtTemp', 'htcTemp');
  const rhMAE = calculateMAE('dhtRh', 'htcRh');

  setText('maeIn', `${formatNumber(tempMAE)} °C`);
  setText('maeOut', `${formatNumber(tempMAE)} °C`);
  setText('maeRh', `${formatNumber(rhMAE)}%`);

  const body = $('validationBody');
  if (!body) return;

  body.innerHTML = VALIDATION_DATA.map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${item.time}</td>
      <td>${formatNumber(item.dhtTemp)}</td>
      <td>${formatNumber(item.htcTemp)}</td>
      <td>${formatNumber(item.dhtRh)}</td>
      <td>${formatNumber(item.htcRh)}</td>
    </tr>
  `).join('');
}

/* =========================================================
   EKSPOR CSV
   ========================================================= */

function downloadCSV(filename, rows) {
  const csv = rows.map(row =>
    row.map(value =>
      `"${String(value ?? '').replace(/"/g, '""')}"`
    ).join(',')
  ).join('\n');

  const blob = new Blob(['\uFEFF' + csv], {
    type: 'text/csv;charset=utf-8;'
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

function exportHistory() {
  const rows = [
    ['No', 'Waktu', 'Suhu (°C)', 'Kelembapan (%)'],
    ...historyData.map((item, index) => [
      index + 1,
      formatDate(item.timestamp),
      item.temperature,
      item.humidity
    ])
  ];

  downloadCSV('orchid-monitor-history.csv', rows);
}

function exportValidation() {
  const rows = [
    ['No', 'Waktu', 'DHT22 Suhu', 'HTC-2 Suhu', 'DHT22 RH', 'HTC-2 RH'],
    ...VALIDATION_DATA.map((item, index) => [
      index + 1,
      item.time,
      item.dhtTemp,
      item.htcTemp,
      item.dhtRh,
      item.htcRh
    ])
  ];

  downloadCSV('orchid-monitor-validation.csv', rows);
}

/* =========================================================
   NAVIGASI HALAMAN
   ========================================================= */

function showPage(pageName) {
  document.querySelectorAll('.page').forEach(page => {
    page.classList.remove('active');
  });

  const target = $(`page-${pageName}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.toggle(
      'active',
      link.dataset.page === pageName
    );
  });

  const activeLink = document.querySelector(
    `.nav-link[data-page="${pageName}"]`
  );

  if (activeLink) {
    setText('topbarTitle', activeLink.textContent.trim());
  }

  const sidebar = $('sidebar');
  if (sidebar) sidebar.classList.remove('open');

  if (pageName === 'analytics' || pageName === 'dashboard') {
    setTimeout(updateCharts, 100);
  }
}

/* =========================================================
   EVENT LISTENERS
   ========================================================= */

function initializeEvents() {
  $('limitsForm')?.addEventListener('submit', saveLimits);
  $('resetLimits')?.addEventListener('click', resetLimits);

  $('profileForm')?.addEventListener('submit', saveProfile);
  $('resetProfile')?.addEventListener('click', resetProfile);

  $('exportHistory')?.addEventListener('click', exportHistory);
  $('exportValidation')?.addEventListener('click', exportValidation);

  $('clearHistory')?.addEventListener('click', () => {
    if (!confirm('Hapus seluruh riwayat data pada dashboard ini?')) return;

    historyData = [];
    saveHistory();

    updateHistoryTable();
    updateDashboard();
    updateKPI();
    updateCharts();

    showToast('Riwayat data berhasil dihapus.');
  });

  $('chartPeriod')?.addEventListener('change', updateCharts);

  $('menuToggle')?.addEventListener('click', () => {
    $('sidebar')?.classList.toggle('open');
  });

  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      showPage(link.dataset.page);
    });
  });

  document.querySelectorAll('[data-go]').forEach(button => {
    button.addEventListener('click', () => {
      showPage(button.dataset.go);
    });
  });

  [
    'researchTitle',
    'orchidType',
    'researchLocation',
    'researchRoom',
    'researchStage'
  ].forEach(id => {
    $(id)?.addEventListener('input', updateProfilePreview);
  });

  window.addEventListener('resize', updateCharts);
}

/* =========================================================
   INISIALISASI APLIKASI
   ========================================================= */

function initializeApp() {
  loadLimits();
  loadHistory();
  loadProfile();

  currentReading = loadJSON(STORAGE_KEYS.lastReading, null);

  if (currentReading) {
    updateDashboard();
    updateMonitoring();
  }

  updateKPI();
  updateHistoryTable();
  updateCharts();
  updateValidation();
  updateRecommendations();
  updateDIKW();

  initializeEvents();

  setText(
    'todayLabel',
    new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    })
  );

  fetchSensorData();

  if (pollTimer) clearInterval(pollTimer);

  pollTimer = setInterval(fetchSensorData, POLLING_INTERVAL);
}

document.addEventListener('DOMContentLoaded', initializeApp);
