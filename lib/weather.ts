import { cacheGet, cacheSet } from "./cache";

type Json = Record<string, unknown>;

export interface VenueWeather {
  venue: string;
  temperatureC: number;
  weather: string;
  windKmh: number;
}

const WEATHER_TTL_MS = 10 * 60_000;
const LOOKUP_TIMEOUT_MS = 2200;

const WEATHER_ZH: Array<[number[], string]> = [
  [[0], "晴"],
  [[1], "大部晴朗"],
  [[2], "局部多云"],
  [[3], "阴"],
  [[45, 48], "雾"],
  [[51, 53, 55, 56, 57], "毛毛雨"],
  [[61, 63, 65, 66, 67], "雨"],
  [[71, 73, 75, 77], "雪"],
  [[80, 81, 82], "阵雨"],
  [[85, 86], "阵雪"],
  [[95, 96, 99], "雷雨"],
];

function weatherLabel(code: number): string {
  for (const [codes, label] of WEATHER_ZH) {
    if (codes.includes(code)) return label;
  }
  return "";
}

async function fetchJson(url: string): Promise<Json> {
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "K3Football/2.4.7" },
    signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`weather ${res.status}`);
  return (await res.json()) as Json;
}

async function geocode(name: string): Promise<{ lat: number; lon: number } | null> {
  const query = name.trim();
  if (!query) return null;
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`;
  const payload = await fetchJson(url);
  const first = Array.isArray(payload.results) ? payload.results[0] : null;
  if (!first || typeof first !== "object") return null;
  const row = first as Json;
  const lat = typeof row.latitude === "number" ? row.latitude : Number(row.latitude);
  const lon = typeof row.longitude === "number" ? row.longitude : Number(row.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

export async function loadVenueWeather(venue: string, city = ""): Promise<VenueWeather | null> {
  const place = venue.trim();
  if (!place) return null;
  const cacheKey = `weather:v1:${place}|${city.trim()}`;
  const cached = cacheGet<VenueWeather | null>(cacheKey);
  if (cached !== null || cacheGet<boolean>(`${cacheKey}:miss`)) return cached;
  try {
    const point = (city.trim() ? await geocode(city).catch(() => null) : null)
      || await geocode(place).catch(() => null);
    if (!point) {
      cacheSet(`${cacheKey}:miss`, true, WEATHER_TTL_MS);
      return null;
    }
    const forecast = await fetchJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${point.lat}&longitude=${point.lon}&current=temperature_2m,weather_code,wind_speed_10m&wind_speed_unit=kmh&timezone=auto`,
    );
    const current = forecast.current && typeof forecast.current === "object" ? forecast.current as Json : {};
    const temperatureC = typeof current.temperature_2m === "number" ? current.temperature_2m : Number(current.temperature_2m);
    const windKmh = typeof current.wind_speed_10m === "number" ? current.wind_speed_10m : Number(current.wind_speed_10m);
    const code = typeof current.weather_code === "number" ? current.weather_code : Number(current.weather_code);
    const weather = Number.isFinite(code) ? weatherLabel(code) : "";
    if (!Number.isFinite(temperatureC) || !Number.isFinite(windKmh) || !weather) {
      cacheSet(`${cacheKey}:miss`, true, WEATHER_TTL_MS);
      return null;
    }
    const result: VenueWeather = {
      venue: place,
      temperatureC: Math.round(temperatureC),
      weather,
      windKmh: Math.round(windKmh),
    };
    cacheSet(cacheKey, result, WEATHER_TTL_MS);
    return result;
  } catch {
    return null;
  }
}
