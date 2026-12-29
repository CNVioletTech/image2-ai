import { afterEach, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ prisma: { $queryRaw: query } }));
vi.mock("@prisma/client", () => ({ Prisma: { sql: vi.fn() } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  query.mockReset();
});

async function loadSettings(values: Record<string, string>) {
  vi.stubEnv("DATABASE_URL", "mock");
  vi.stubEnv("DEFAULT_GENERATION_PROVIDER", "stability_ai");
  vi.stubEnv("OPENAI_IMAGE_MODEL", "env-model");
  vi.stubEnv("OPENAI_API_KEY", "env");
  query.mockResolvedValue(Object.entries(values).map(([key, value]) => ({ key, value, isEncrypted: false })));
  return import("@/lib/settings");
}

it("falls back to the official endpoint without saved settings", async () => {
  const settings = await loadSettings({});
  expect((await settings.getPublicAppSettings()).defaultGenerationProvider).toBe("stability_ai");
  expect(await settings.getOpenAICompatibleRuntimeChannels()).toMatchObject([
    { baseUrl: "https://api.openai.com/v1", model: "env-model", apiKey: "env" },
  ]);
});

it("prefers saved provider, model and key over environment defaults", async () => {
  const settings = await loadSettings({
    defaultGenerationProvider: "openai", openaiImageModel: "saved-model", openaiApiKey: "saved",
  });
  expect((await settings.getPublicAppSettings()).defaultGenerationProvider).toBe("openai");
  expect(await settings.getOpenAICompatibleRuntimeChannels()).toMatchObject([
    { baseUrl: "https://api.openai.com/v1", model: "saved-model", apiKey: "saved" },
  ]);
});

it("uses only enabled channels, in priority order, with their own keys and models", async () => {
  const settings = await loadSettings({
    openaiCompatibleChannels: JSON.stringify([
      { model: "second", priority: 2, apiKey: "two" },
      { model: "off", priority: 0, enabled: false },
      { model: "first", priority: 1, baseUrl: "https://images.example.com/v1/", apiKey: "one" },
    ]),
  });
  expect(await settings.getOpenAICompatibleRuntimeChannels()).toMatchObject([
    { baseUrl: "https://images.example.com/v1", model: "first", apiKey: "one" },
    { model: "second", apiKey: "two" },
  ]);
});

it("does not fall back to the environment when all saved channels are disabled", async () => {
  const settings = await loadSettings({
    openaiCompatibleChannels: JSON.stringify([{ model: "off", enabled: false }]),
  });
  expect(await settings.getOpenAICompatibleRuntimeChannels()).toEqual([]);
});
