import { getStore } from "@netlify/blobs";
import readSensor from "./sensor.mjs";

const LIMIT = 2000;
const KEY = "readings";

export default async (request, context) => {
  const reply = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    });

  if (request.method !== "GET") {
    return reply({ success: false }, 405);
  }

  const response = await readSensor(request, context);
  const data = await response.json();

  try {
    const store = getStore({
      name: process.env.ORCHID_HISTORY_STORE ||
        "orchid-v6-preview",
      consistency: "strong"
    });

    const entry =
      response.ok &&
      data.success === true &&
      data.sensorOnline === true
        ? {
            timestamp: new Date(data.timestamp).toISOString(),
            temp: data.temperature,
            humidity: data.humidity,
            sequence: String(data.sequence),
            latency: data.latency
          }
        : null;

    for (let attempt = 0; attempt < 5; attempt++) {
      const current = await store.getWithMetadata(
        KEY, { type: "json" }
      );

      const history = Array.isArray(current?.data)
        ? current.data : [];

      if (!entry || history.some(
        r => r.timestamp === entry.timestamp
      )) {
        return reply({
          ...data,
          history,
          storageSynced: true
        }, response.status);
      }

      const updated = [...history, entry]
        .sort((a, b) =>
          Date.parse(a.timestamp) -
          Date.parse(b.timestamp)
        )
        .slice(-LIMIT);

      const result = await store.setJSON(
        KEY,
        updated,
        current
          ? { onlyIfMatch: current.etag }
          : { onlyIfNew: true }
      );

      if (result.modified) {
        return reply({
          ...data,
          history: updated,
          storageSynced: true
        }, response.status);
      }
    }

    throw new Error("Penyimpanan sedang sibuk");

  } catch (error) {
    console.error("Storage error:", error);

    return reply({
      ...data,
      storageSynced: false,
      storageError: "Sinkronisasi riwayat gagal"
    }, response.status);
  }
};
