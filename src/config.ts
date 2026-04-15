import { z } from "zod";
import dotenv from "dotenv";

// Load .env file before validating
dotenv.config();

/**
 * Zod schema for all required environment variables.
 * The app will fail fast on startup if any variable is missing or invalid.
 */
const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .url("DATABASE_URL must be a valid connection string"),
  REDIS_URL: z
    .string()
    .url("REDIS_URL must be a valid connection string"),
  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(3000),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PLATFORM_FEE_PCT: z.coerce
    .number()
    .min(0)
    .max(100)
    .default(5),
  BIDDING_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(5000),
});

export type EnvConfig = z.infer<typeof envSchema>;

function loadConfig(): EnvConfig {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const formatted = result.error.format();
    console.error("❌ Invalid environment variables:", formatted);
    throw new Error("Failed to validate environment variables");
  }

  return result.data;
}

/** Validated, typed configuration — import this everywhere. */
export const config = loadConfig();
