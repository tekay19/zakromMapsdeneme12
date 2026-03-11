import Redis from "ioredis";

const globalForRedis = global as unknown as { redis: Redis };

export const redis =
    globalForRedis.redis ||
    new Redis(process.env.REDIS_URL || "redis://localhost:6379");

// Prevent ioredis from crashing the process when Redis is down
redis.on("error", (err) => {
    console.error("[Redis Error]", err.message);
});

if (process.env.NODE_ENV !== "production") globalForRedis.redis = redis;
