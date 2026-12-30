const blockedFetch: typeof fetch = (async (input) => {
  const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`tests must not use the network: ${target}`);
}) as typeof fetch;

globalThis.fetch = blockedFetch;
