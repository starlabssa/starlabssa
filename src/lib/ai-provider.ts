import "server-only";

export const AI_PROVIDER = {
  baseUrl: "https://api.deepseek.com",
  model: process.env.TUTOR_MODEL || "deepseek-flash",
  apiKeyEnv: "DEEPSEEK_API_KEY",
} as const;
