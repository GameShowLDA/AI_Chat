export function isLikelyOllamaPayloadError(message: string): boolean {
  return /(^|[^0-9])400([^0-9]|$)/.test(message) || /модель вернула ошибку|не найдена в ollama|проверяю формат запроса/i.test(message);
}

export function pickFallbackModel(models: string[], currentModel: string): string | null {
  const normalizedCurrent = currentModel.toLowerCase();
  const priorities = normalizedCurrent.includes('qwen')
    ? [/deepseek/i, /llama/i, /mistral/i]
    : [/qwen/i, /llama/i, /mistral/i, /deepseek/i];

  for (const pattern of priorities) {
    const candidate = models.find((model) => pattern.test(model) && model.toLowerCase() !== normalizedCurrent);
    if (candidate) return candidate;
  }

  return models.find((model) => model.toLowerCase() !== normalizedCurrent) ?? null;
}
