// The only file that reads environment variables.
const env = process.env;

export const config = {
  port: Number(env.PORT || 3000),
  databaseUrl: env.DATABASE_URL || '',
  publicUrl: env.PUBLIC_URL || 'http://localhost:3000',

  tmsBaseUrl: env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net',
  tmsApiKey: env.TMS_API_KEY || '',
  demoMode: env.DEMO_MODE === 'true', // simulated customers instead of the full NDR feed
  evalHooksEnabled: env.EVAL_HOOKS_ENABLED === 'true',

  opsUsername: env.OPS_USERNAME || '',
  opsPassword: env.OPS_PASSWORD || '',
  sessionSecret: env.SESSION_SECRET || '',

  groqApiKey: env.GROQ_API_KEY || '',

  reminderAfterMinutes: Number(env.REMINDER_AFTER_MINUTES || 60),
  ingestMaxPages: Number(env.INGEST_MAX_PAGES || 40),
};
