export const env = {
  port: Number(process.env.OLLAMA_STUDIO_PORT ?? 4141),
  ollamaUrl: process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434',
  projectRoot: process.env.OLLAMA_STUDIO_PROJECT_ROOT ?? process.cwd()
} as const;
