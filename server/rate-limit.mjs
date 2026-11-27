export function consume(bucket, now, burst, perSecond) {
  bucket.remaining = Math.min(burst, bucket.remaining + Math.max(0, now - bucket.updated) * perSecond / 1000);
  bucket.updated = now;
  if (bucket.remaining < 1) return false;
  bucket.remaining -= 1;
  return true;
}

export function clientLimiter(now, burst, rate) {
  const clients = new Map();
  let lastCleanup = now();
  return address => {
    const time = now();
    if (time - lastCleanup >= 30_000) {
      for (const [key, bucket] of clients) if (time - bucket.updated >= 90_000) clients.delete(key);
      lastCleanup = time;
    }
    let bucket = clients.get(address);
    if (!bucket) {
      if (clients.size >= 8192) return false;
      bucket = { remaining: burst, updated: time };
      clients.set(address, bucket);
    }
    return consume(bucket, time, burst, rate);
  };
}
