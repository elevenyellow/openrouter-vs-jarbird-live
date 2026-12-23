/**
 * Public keyless feed client for JarBird sightings and models catalogues.
 */

export const DEFAULT_SIGHTINGS_URL = "https://jarbird.com/api/v1/sightings";
export const DEFAULT_MODELS_URL = "https://jarbird.com/api/v1/models?limit=1000";
export const USER_AGENT = "openrouter-bill-diff/0.1.0 (+https://github.com/elevenyellow/openrouter-vs-jarbird-live)";

const DEFAULT_CACHE_TTL_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 15_000;

export class FeedClient {
  constructor(options = {}) {
    this.sightingsUrl = options.sightingsUrl || process.env.JARBIRD_SIGHTINGS_URL || DEFAULT_SIGHTINGS_URL;
    this.modelsUrl = options.modelsUrl || process.env.JARBIRD_MODELS_URL || DEFAULT_MODELS_URL;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this._cache = { sightings: null, models: null };
  }

  async _fetchJson(url, label) {
    if (typeof this.fetchImpl !== "function") {
      throw new Error("Global fetch is unavailable. Node.js >=20 is required.");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": USER_AGENT,
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch ${label} (${response.status} ${response.statusText}) from ${url}`);
      }
      return await response.json();
    } catch (err) {
      if (err?.name === "AbortError") {
        throw new Error(`Timed out after ${this.timeoutMs}ms fetching ${label} from ${url}`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async getSightings({ forceRefresh = false } = {}) {
    const now = Date.now();
    if (!forceRefresh && this._cache.sightings && now - this._cache.sightings.at < this.cacheTtlMs) {
      return this._cache.sightings.value;
    }
    const raw = await this._fetchJson(this.sightingsUrl, "JarBird sightings");
    const data = raw?.data ?? raw;
    if (!data || !Array.isArray(data.models) || !Array.isArray(data.birds)) {
      throw new Error("Unexpected JarBird sightings schema: expected data.models[] and data.birds[].");
    }
    this._cache.sightings = { at: now, value: data };
    return data;
  }

  async getModels({ forceRefresh = false } = {}) {
    const now = Date.now();
    if (!forceRefresh && this._cache.models && now - this._cache.models.at < this.cacheTtlMs) {
      return this._cache.models.value;
    }
    const raw = await this._fetchJson(this.modelsUrl, "JarBird models");
    const list = Array.isArray(raw?.data) ? raw.data : Array.isArray(raw) ? raw : null;
    if (!list) {
      throw new Error("Unexpected JarBird models schema: expected data[].");
    }
    this._cache.models = { at: now, value: list };
    return list;
  }

  async getFeeds(options = {}) {
    const [sightings, models] = await Promise.all([
      this.getSightings(options),
      this.getModels(options),
    ]);
    return { sightings, models };
  }
}
