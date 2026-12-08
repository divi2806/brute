import type { MarketConfig } from "./feeds";

const symbols: Record<string, string> = {
  BTCUSD: "BTC",
  ETHUSD: "ETH",
  SOLUSD: "SOL",
  XAUUSD: "xyz:GOLD",
  XAGUSD: "xyz:SILVER",
  EURUSD: "xyz:EUR",
  AAPLUSD: "xyz:AAPL",
  TSLAUSD: "xyz:TSLA",
};

export function referenceSymbol(market: MarketConfig) {
  return symbols[market.key];
}

export async function referenceInfo<T>(
  body: object,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Reference market unavailable");
  return response.json();
}

export function subscribeReference<T>(
  subscription: {
    type: "candle" | "activeAssetCtx";
    coin: string;
    interval?: string;
  },
  onData: (data: T) => void,
  onDisconnect: () => void,
) {
  let socket: WebSocket;
  let retry: ReturnType<typeof setTimeout>;
  let stopped = false;
  let delay = 1000;
  let lastMessage = 0;

  function connect() {
    if (stopped) return;
    socket = new WebSocket("wss://api.hyperliquid.xyz/ws");
    lastMessage = Date.now();
    socket.onopen = () =>
      socket.send(JSON.stringify({ method: "subscribe", subscription }));
    socket.onmessage = (event) => {
      try {
        const { channel, data } = JSON.parse(event.data);
        if (channel !== subscription.type) return;
        lastMessage = Date.now();
        delay = 1000;
        onData(data);
      } catch {}
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (stopped) return;
      onDisconnect();
      retry = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 15000);
    };
  }

  connect();
  const watchdog = setInterval(() => {
    if (
      socket.readyState < WebSocket.CLOSING &&
      Date.now() - lastMessage > 35000
    )
      socket.close();
  }, 5000);
  return () => {
    stopped = true;
    clearInterval(watchdog);
    clearTimeout(retry);
    socket.onmessage = null;
    socket.close();
  };
}
