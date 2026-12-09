import { createHash } from "node:crypto";

const LIMIT = 5;
const WINDOW_SECONDS = 60;
const WINDOW_MS = WINDOW_SECONDS * 1000;
const MAX_LOCAL_BUCKETS = 5_000;

type LocalBucket = { count: number; resetAt: number };
type RateLimitResult = { allowed: boolean; retryAfter?: number; unavailable?: boolean };

const localBuckets = new Map<string, LocalBucket>();

const INCREMENT_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return count
`;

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
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!redisUrl && !redisToken) {
    if (process.env.NODE_ENV === "production") return { allowed: false, unavailable: true };
    const key = createHash("sha256").update(ip).digest("hex");
    return localRateLimit(key, now);
  }
  if (!redisUrl || !redisToken) return { allowed: false, unavailable: true };

  try {
    const endpoint = new URL(redisUrl);
    if (endpoint.protocol !== "https:") return { allowed: false, unavailable: true };

    const ipHash = createHash("sha256").update(ip).digest("hex");
    const windowId = Math.floor(now / WINDOW_MS);
    const key = `pdf2ledger:convert:${windowId}:${ipHash}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["EVAL", INCREMENT_SCRIPT, 1, key, WINDOW_SECONDS]),
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return { allowed: false, unavailable: true };

    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null || typeof (payload as { result?: unknown }).result !== "number") {
      return { allowed: false, unavailable: true };
    }
    const count = (payload as { result: number }).result;
    return count <= LIMIT
      ? { allowed: true }
      : { allowed: false, retryAfter: WINDOW_SECONDS - Math.floor((now % WINDOW_MS) / 1000) };
  } catch {
    return { allowed: false, unavailable: true };
  }
}
