export default async (request, context) => {
  const token = process.env.BLYNK_AUTH_TOKEN;
  const MAX_DATA_AGE = 15000;

  function reply(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    });
  }

  if (!token) {
    return reply({
      success: false,
      error: "Blynk token belum dikonfigurasi"
    }, 500);
  }

  try {
    const base = "https://blynk.cloud/external/api";
    const auth = encodeURIComponent(token);

    async function getPin(pin) {
      const response = await fetch(
        `${base}/get?token=${auth}&${pin}`,
        { cache: "no-store" }
      );

      if (!response.ok) {
        throw new Error(`Gagal mengambil data ${pin}`);
      }

      return (await response.text()).trim();
    }

    const statusResponse = await fetch(
      `${base}/isHardwareConnected?token=${auth}`,
      { cache: "no-store" }
    );

    if (!statusResponse.ok) {
      throw new Error("Status ESP32 tidak dapat diperiksa");
    }

    const connection = (await statusResponse.text()).trim();

    if (connection === "false") {
      return reply({
        success: false,
        sensorOnline: false,
        hardwareOnline: false,
        error: "ESP32 tidak terhubung ke Blynk"
      });
    }

    if (connection !== "true") {
      throw new Error("Respons koneksi tidak valid");
    }

    const [temp, hum, timestamp, sequence] =
      await Promise.all([
        getPin("V0"),
        getPin("V1"),
        getPin("V2"),
        getPin("V3")
      ]);

    const temperature = Number(temp);
    const humidity = Number(hum);
    const sampleTime = Date.parse(timestamp);

    if (
      !temp || !hum ||
      !Number.isFinite(temperature) ||
      !Number.isFinite(humidity) ||
      temperature < -40 ||
      temperature > 80 ||
      humidity < 0 ||
      humidity > 100
    ) {
      throw new Error("Data sensor tidak valid");
    }

    if (
      !Number.isFinite(sampleTime) ||
      !/^\d+$/.test(sequence)
    ) {
      throw new Error("Timestamp atau sequence tidak valid");
    }

    const receivedAt = Date.now();
    const latency = receivedAt - sampleTime;

    if (latency > MAX_DATA_AGE || latency < 0) {
      return reply({
        success: false,
        sensorOnline: false,
        hardwareOnline: true,
        timestamp,
        sequence,
        error: "Data sensor tidak terbaru atau waktu tidak sinkron"
      });
    }

    return reply({
      success: true,
      sensorOnline: true,
      hardwareOnline: true,
      temperature,
      humidity,
      timestamp,
      sequence,
      receivedAt: new Date(receivedAt).toISOString(),
      latency,
      source: "Blynk"
    });

  } catch (error) {
    return reply({
      success: false,
      sensorOnline: null,
      error: error.message
    }, 502);
  }
};
