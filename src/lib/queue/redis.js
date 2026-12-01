import Redis from "ioredis";

// =============================================================================
// REDIS CONNECTION CONFIGURATION FOR BULLMQ
// =============================================================================

const REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";

/**
 * Membuat instance koneksi IORedis dengan konfigurasi standar BullMQ
 * - maxRetriesPerRequest: null (Wajib untuk BullMQ)
 * - enableReadyCheck: false
 */
export function createRedisConnection({ persistent = false } = {}) {
  const connection = new Redis(REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: !persistent,
    connectTimeout: 2000,
    retryStrategy(times) {
      if (persistent) {
        return Math.min(times * 500, 10000);
      }
      // Bounded retry untuk web request producer agar tidak hang saat Redis mati
      if (times > 2) return null;
      return 500;
    },
    reconnectOnError() {
      return persistent;
    },
  });

  connection.on("error", () => {
    // Suppress unhandled event emitter error
  });

  return connection;
}

// Singleton connection untuk producer
let sharedProducerConnection = null;

export function getProducerConnection() {
  if (!sharedProducerConnection) {
    sharedProducerConnection = createRedisConnection();
  }
  return sharedProducerConnection;
}
