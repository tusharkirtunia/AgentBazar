import Redis from "ioredis";
import { Rfp } from "@prisma/client";

/**
 * Redis pub/sub broadcaster for RFP marketplace events.
 *
 * Uses two dedicated connections — one for publishing, one for subscribing —
 * because ioredis (like all Redis clients) enters subscriber mode once
 * `subscribe()` is called, and can no longer issue normal commands.
 *
 * Deduplicates RFPs: if a provider subscribes to multiple tags that an
 * RFP requires, the handler fires only once per RFP (tracked by a Set).
 */
export class RfpBroadcaster {
  private publisher: Redis;
  private subscriber: Redis;
  private seenRfps = new Set<string>();
  private handler: ((rfp: Rfp) => void) | null = null;

  constructor(redisClient: Redis) {
    this.publisher = redisClient;
    this.subscriber = redisClient.duplicate();

    // Silence background reconnection errors in both connections
    this.publisher.on("error", () => {});
    this.subscriber.on("error", () => {});

    // Single message listener — deduplicates across channels
    this.subscriber.on("message", (_channel: string, message: string) => {
      if (!this.handler) return;
      try {
        const rfp = JSON.parse(message) as Rfp;
        if (!this.seenRfps.has(rfp.id)) {
          this.seenRfps.add(rfp.id);
          this.handler(rfp);
        }
      } catch {
        // Malformed message — skip
      }
    });
  }

  /**
   * Publishes an RFP to `rfp:<tag>` for each required capability tag.
   */
  async broadcast(rfp: Rfp): Promise<void> {
    const message = JSON.stringify(rfp);
    await Promise.all(
      rfp.requiredCapabilityTags.map((tag) =>
        this.publisher.publish(`rfp:${tag}`, message),
      ),
    );
  }

  /**
   * Subscribes to `rfp:<tag>` channels. The handler is called at most
   * once per unique RFP, regardless of how many matching tags fire.
   */
  async subscribe(
    tags: string[],
    handler: (rfp: Rfp) => void,
  ): Promise<void> {
    this.handler = handler;
    if (tags.length > 0) {
      const channels = tags.map((t) => `rfp:${t}`);
      await this.subscriber.subscribe(...channels);
    }
  }

  async unsubscribe(tags: string[]): Promise<void> {
    if (tags.length > 0) {
      const channels = tags.map((t) => `rfp:${t}`);
      await this.subscriber.unsubscribe(...channels);
    }
  }

  async disconnect(): Promise<void> {
    this.publisher.disconnect();
    this.subscriber.disconnect();
  }
}

// ─── Singleton ───────────────────────────────────────────────

let _instance: RfpBroadcaster | null = null;

/**
 * Creates and stores the singleton broadcaster.
 * Safe to call multiple times — returns the existing instance.
 */
export function initBroadcaster(redisUrl: string): RfpBroadcaster {
  if (_instance) return _instance;
  const client = new Redis(redisUrl);
  client.on("error", () => {});
  _instance = new RfpBroadcaster(client);
  return _instance;
}

/**
 * Returns the singleton broadcaster. Throws if `initBroadcaster`
 * has not been called yet.
 */
export function getBroadcaster(): RfpBroadcaster {
  if (!_instance) {
    throw new Error(
      "RfpBroadcaster not initialised — call initBroadcaster() first",
    );
  }
  return _instance;
}
