import { createHash } from "node:crypto";

const LIMIT = 5;
const WINDOW_SECONDS = 60;
const WINDOW_MS = WINDOW_SECONDS * 1000;
const MAX_LOCAL_BUCKETS = 5_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAILY_LIMIT = 300;

type LocalBucket = { count: number; resetAt: number };
type RateLimitResult = { allowed: boolean; retryAfter?: number; unavailable?: boolean };
type RedisConfig = { url: URL; token: string } | "local" | "unavailable";

const localBuckets = new Map<string, LocalBucket>();
const localDaily = { dayId: -1, count: 0 };

const INCREMENT_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return count
`;

// Global cap on conversions per UTC day, so total Gemini spend stays bounded
// even if many different IPs are used. Override with CONVERT_DAILY_LIMIT.
function getDailyLimit() {
  const parsed = Number.parseInt(process.env.CONVERT_DAILY_LIMIT ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_DAILY_LIMIT;
}

function getRedisConfig(): RedisConfig {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!redisUrl && !redisToken) {
    return process.env.NODE_ENV === "production" ? "unavailable" : "local";
  }
  if (!redisUrl || !redisToken) return "unavailable";

  try {
    const url = new URL(redisUrl);
    return url.protocol === "https:" ? { url, token: redisToken } : "unavailable";
  } catch {
    return "unavailable";
  }
}

// Atomically increments a counter and sets its expiry on first use. Returns null on any failure.
async function redisIncrement(config: { url: URL; token: string }, key: string, ttlSeconds: number) {
  try {
    const response = await fetch(config.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["EVAL", INCREMENT_SCRIPT, 1, key, ttlSeconds]),
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return null;

    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null || typeof (payload as { result?: unknown }).result !== "number") {
      return null;
    }
    return (payload as { result: number }).result;
  } catch {
    return null;
  }
}

function localRateLimit(key: string, now: number): RateLimitResult {
  let bucket = localBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (localBuckets.size >= MAX_LOCAL_BUCKETS) {
      for (const [storedKey, storedBucket] of localBuckets) {
        if (storedBucket.resetAt <= now) localBuckets.delete(storedKey);
      }
    }
    if (localBuckets.size >= MAX_LOCAL_BUCKETS && !localBuckets.has(key)) {
      return { allowed: false, retryAfter: WINDOW_SECONDS };
    }
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    localBuckets.set(key, bucket);
  }

  if (bucket.count >= LIMIT) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { allowed: true };
}

export async function checkConversionRateLimit(ip: string, now = Date.now()): Promise<RateLimitResult> {
  const config = getRedisConfig();
  const ipHash = createHash("sha256").update(ip).digest("hex");

  if (config === "unavailable") return { allowed: false, unavailable: true };
  if (config === "local") return localRateLimit(ipHash, now);

  const windowId = Math.floor(now / WINDOW_MS);
  const count = await redisIncrement(config, `pdf2ledger:convert:${windowId}:${ipHash}`, WINDOW_SECONDS);
  if (count === null) return { allowed: false, unavailable: true };

  return count <= LIMIT
    ? { allowed: true }
    : { allowed: false, retryAfter: WINDOW_SECONDS - Math.floor((now % WINDOW_MS) / 1000) };
}

// Call right before sending a PDF to Gemini, so only real conversions use up the daily budget.
export async function checkDailyConversionBudget(now = Date.now()): Promise<RateLimitResult> {
  const config = getRedisConfig();
  const limit = getDailyLimit();
  const dayId = Math.floor(now / DAY_MS);
  const retryAfter = Math.max(1, Math.ceil(((dayId + 1) * DAY_MS - now) / 1000));

  if (config === "unavailable") return { allowed: false, unavailable: true };
  if (config === "local") {
    if (localDaily.dayId !== dayId) {
      localDaily.dayId = dayId;
      localDaily.count = 0;
    }
    if (localDaily.count >= limit) return { allowed: false, retryAfter };
    localDaily.count += 1;
    return { allowed: true };
  }

  const count = await redisIncrement(config, `pdf2ledger:convert:daily:${dayId}`, 2 * 24 * 60 * 60);
  if (count === null) return { allowed: false, unavailable: true };
  return count <= limit ? { allowed: true } : { allowed: false, retryAfter };
}
