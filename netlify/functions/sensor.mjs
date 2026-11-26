export default async (request, context) => {
  const token = process.env.BLYNK_AUTH_TOKEN;

  if (!token) {
    return new Response(
      JSON.stringify({
        error: "Blynk token belum dikonfigurasi"
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json"
        }
      }
    );
  }

  try {
    async function getPin(pin) {
      const url =
        `https://blynk.cloud/external/api/get?token=${encodeURIComponent(token)}&${pin}`;

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`Gagal mengambil data ${pin}`);
      }

      const value = await response.text();
      const number = Number(value.trim());

      if (!Number.isFinite(number)) {
        throw new Error(`Data ${pin} tidak valid`);
      }

      return number;
    }

    const [temperature, humidity] = await Promise.all([
      getPin("V0"),
      getPin("V1")
    ]);

    return new Response(
      JSON.stringify({
        success: true,
        temperature,
        humidity,
        timestamp: new Date().toISOString(),
        source: "Blynk"
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store"
        }
      }
    );

  } catch (error) {
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message
      }),
      {
        status: 502,
        headers: {
          "Content-Type": "application/json"
        }
      }
    );
  }
};
