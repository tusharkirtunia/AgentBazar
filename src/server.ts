import { config } from "./config";
import { buildApp } from "./app";
import { initBroadcaster } from "./market/broadcaster";

async function main(): Promise<void> {
  // Initialise Redis broadcaster before building the app
  initBroadcaster(config.REDIS_URL);

  const app = await buildApp();

  // --- Graceful shutdown ---
  const signals: NodeJS.Signals[] = ["SIGTERM", "SIGINT"];
  for (const signal of signals) {
    process.on(signal, async () => {
      app.log.info(`Received ${signal}, shutting down gracefully…`);
      await app.close();
      process.exit(0);
    });
  }

  try {
    await app.listen({ port: config.PORT, host: "0.0.0.0" });
    app.log.info(`Server running on port ${config.PORT}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
