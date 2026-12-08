import { readFile } from "node:fs/promises";
import path from "node:path";
import sources from "../../../../../public/logos/markets/sources.json";

export async function GET(_: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  if (!Object.hasOwn(sources, asset)) return new Response(null, { status: 404 });
  const { source, file } = sources[asset as keyof typeof sources];
  const headers = {
    "Content-Type": "image/svg+xml",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  };
  try {
    const upstream = await fetch(source, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(3500) });
    if (upstream.ok && upstream.headers.get("content-type")?.startsWith("image/svg+xml")) {
      return new Response(await upstream.arrayBuffer(), { headers: { ...headers, "Cache-Control": "public, max-age=86400" } });
    }
  } catch {}
  const svg = await readFile(path.join(process.cwd(), "public/logos/markets", file), "utf8");
  return new Response(svg, { headers: { ...headers, "Cache-Control": "public, max-age=300" } });
}
