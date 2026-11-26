import { EDGE_USER_AGENT } from "#scripts/lib/edge-tts/constants.ts";

type EdgeWebSocketConstructor = new (url: string, init: { headers: Record<string, string> }) => WebSocket;

// Node's WebSocket takes headers, which the DOM constructor type does not declare
const EdgeWebSocket: EdgeWebSocketConstructor = Object.getOwnPropertyDescriptor(globalThis, "WebSocket")?.value;

export function openEdgeSocket(url: string) {
  return new EdgeWebSocket(url, {
    headers: {
      "User-Agent": EDGE_USER_AGENT
    }
  });
}
