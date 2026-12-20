// Bridge helper: ask ONE published action on a partner site, read-only, with a fresh request id.
// You need the agentic-web runtime (action-transport.js) hosted on YOUR origin: copy it unchanged from the organisers'
// repository (cognizant-ai-labs/agentic-web). This file does not bundle it. Inject the client class so tests need no network.

export async function requestOnce({ bridgeUrl, name, args, Client, appName = "my-app" }) {
  if (!Client) throw new Error("pass the runtime's ActionBridgeClient as Client");
  const client = new Client(bridgeUrl, appName);
  try {
    await client.connect(false); // false: read-only
    return await client.request("execute", { name, args, requestId: globalThis.crypto.randomUUID() });
  } finally {
    client.dispose();
  }
}
