export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgresql://catraca:catraca@localhost:5432/catraca',
  sessionSecret:
    process.env.SESSION_SECRET ?? 'catraca-local-dev-session-secret-2026',
  partnerApiKey:
    process.env.PARTNER_API_KEY ?? 'catraca-partner-key-2026',
  gatewayMode: process.env.GATEWAY_MODE ?? 'simulated',
  gatewayFastMinMs: Number(process.env.GATEWAY_FAST_MIN_MS ?? 2000),
  gatewayFastMaxMs: Number(process.env.GATEWAY_FAST_MAX_MS ?? 5000),
  gatewaySlowMinMs: Number(process.env.GATEWAY_SLOW_MIN_MS ?? 30000),
  gatewaySlowMaxMs: Number(process.env.GATEWAY_SLOW_MAX_MS ?? 40000),
};
