// ========================================
// ORCHID MONITOR - APPLICATION JAVASCRIPT
// ICT 5B KELOMPOK 6
// ========================================

// Endpoint pengambilan data dari Netlify Function
const API_URL = "/.netlify/functions/sensor";

// Rentang operasional sementara.
// WAJIB disesuaikan dengan literatur dan
// ketentuan lingkungan laboratorium.
const LIMITS = {
    tempMin: 20,
    tempMax: 28,
    humidityMin: 50,
    humidityMax: 80
};

let historyData = [];
let totalViolations = 0;

const $ = (id) => document.getElementById(id);

// Format angka
function formatNumber(value) {
    return Number(value).toFixed(1);
}

// Menentukan status lingkungan
function getEnvironmentStatus(temp, humidity) {
    if (
        temp < LIMITS.tempMin ||
        temp > LIMITS.tempMax ||
        humidity < LIMITS.humidityMin ||
        humidity > LIMITS.humidityMax
    ) {
        return "WASPADA";
    }

    return "NORMAL";
}

// Rekomendasi berdasarkan pembacaan sensor
function getRecommendation(temp, humidity) {
    const recommendations = [];

    if (temp < LIMITS.tempMin) {
        recommendations.push(
            "Suhu berada di bawah rentang operasional sementara. Periksa kondisi pendingin ruangan."
        );
    }

    if (temp > LIMITS.tempMax) {
        recommendations.push(
            "Suhu berada di atas rentang operasional sementara. Periksa sirkulasi dan pendingin ruangan."
        );
    }

    if (humidity < LIMITS.humidityMin) {
        recommendations.push(
            "Kelembapan relatif berada di bawah rentang sementara. Periksa kondisi lingkungan ruangan."
        );
    }

    if (humidity > LIMITS.humidityMax) {
        recommendations.push(
            "Kelembapan relatif berada di atas rentang sementara. Periksa ventilasi ruangan."
        );
    }

    if (recommendations.length === 0) {
        return "Suhu dan kelembapan berada dalam rentang operasional sementara. Lanjutkan pemantauan secara berkala.";
    }

    return recommendations.join(" ");
}

// Memperbarui status koneksi
function setConnection(status) {
    $("connectionStatus").textContent = status;
}

// Memperbarui dashboard
function updateDashboard(temp, humidity) {
    const status = getEnvironmentStatus(temp, humidity);

    $("temperature").textContent =
        formatNumber(temp) + " °C";

    $("humidity").textContent =
        formatNumber(humidity) + " %";

    $("environmentStatus").textContent = status;

    $("statusDescription").textContent =
        status === "NORMAL"
            ? "Kondisi berada dalam rentang operasional sementara."
            : "Terdapat parameter lingkungan yang perlu diperiksa.";

    $("recommendation").textContent =
        getRecommendation(temp, humidity);

    // Simpan riwayat
    const now = new Date();

    historyData.push({
        time: now.toLocaleTimeString("id-ID"),
        temp: temp,
        humidity: humidity,
        status: status
    });

    if (status !== "NORMAL") {
        totalViolations++;
    }

    // Maksimal 100 data di memori
    if (historyData.length > 100) {
        historyData.shift();
    }

    updateKPI();
    updateHistory();
    drawChart();
}

// Menghitung KPI
function updateKPI() {
    if (historyData.length === 0) return;

    const temps = historyData.map(item => item.temp);

    const average =
        temps.reduce((a, b) => a + b, 0) / temps.length;

    const maximum = Math.max(...temps);
    const minimum = Math.min(...temps);

    const normalCount = historyData.filter(
        item => item.status === "NORMAL"
    ).length;

    const compliance =
        (normalCount / historyData.length) * 100;

    $("averageTemp").textContent =
        formatNumber(average) + " °C";

    $("maxTemp").textContent =
        formatNumber(maximum) + " °C";

    $("minTemp").textContent =
        formatNumber(minimum) + " °C";

    $("compliance").textContent =
        formatNumber(compliance) + " %";

    $("violations").textContent =
        totalViolations;
}

// Membuat tabel riwayat
function updateHistory() {
    const body = $("historyBody");

    body.innerHTML = "";

    historyData.slice().reverse().forEach(item => {
        const row = document.createElement("tr");

        const values = [
            item.time,
            formatNumber(item.temp) + " °C",
            formatNumber(item.humidity) + " %",
            item.status
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        body.appendChild(row);
    });
}

// Membuat grafik sederhana tanpa library tambahan
function drawChart() {
    const canvas = $("monitoringChart");

    if (!canvas) return;

    const ctx = canvas.getContext("2d");

    const width = canvas.width = canvas.clientWidth * 2;
    const height = canvas.height = 300;

    ctx.clearRect(0, 0, width, height);

    if (historyData.length < 2) {
        $("chartMessage").textContent =
            "Grafik membutuhkan minimal dua data pengukuran.";

        return;
    }

    $("chartMessage").textContent =
        "Grafik perubahan suhu dan kelembapan berdasarkan riwayat pengukuran.";

    const data = historyData.slice(-30);

    const padding = 40;
    const chartWidth = width - padding * 2;
    const chartHeight = height - padding * 2;

    function drawLine(values, min, max) {
        ctx.beginPath();

        values.forEach((value, index) => {
            const x = padding +
                (index / (values.length - 1)) * chartWidth;

            const y = height - padding -
                ((value - min) / (max - min)) * chartHeight;

            if (index === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        });

        ctx.stroke();
    }

    ctx.lineWidth = 4;

    // Garis suhu
    ctx.strokeStyle = "#2b8062";

    drawLine(
        data.map(item => item.temp),
        0,
        50
    );

    // Garis kelembapan
    ctx.strokeStyle = "#8b65c9";

    drawLine(
        data.map(item => item.humidity),
        0,
        100
    );
}

// Mengambil data dari server
async function fetchSensorData() {
    try {
        const response = await fetch(API_URL, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("Server tidak merespons");
        }

        const data = await response.json();

        const temp = Number(data.temperature);
        const humidity = Number(data.humidity);

        if (
            !Number.isFinite(temp) ||
            !Number.isFinite(humidity)
        ) {
            throw new Error("Data sensor tidak valid");
        }

        setConnection("Terhubung");

        updateDashboard(temp, humidity);

    } catch (error) {
        console.error("Kesalahan sensor:", error);

        setConnection("Menunggu koneksi sensor");
    }
}

// Jalankan aplikasi
document.addEventListener("DOMContentLoaded", () => {
    fetchSensorData();

    // Memperbarui data setiap 5 detik
    setInterval(fetchSensorData, 5000);
});