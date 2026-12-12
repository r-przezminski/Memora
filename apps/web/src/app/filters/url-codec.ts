// Stan filtra w adresie (pkt 4 specyfikacji): JSON skompresowany deflate-raw (natywne
// CompressionStream) i zakodowany base64url. Prefiks "z" = skompresowany, "j" = surowy JSON
// (gdy przeglądarka nie ma CompressionStream). Dekodowanie odporne na śmieci (zwraca null).

const MAX_ENCODED = 8000;

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  const out = new Response(source.pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodeFilter(value: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(value));
  if (typeof CompressionStream === 'undefined') return `j${toBase64Url(json)}`;
  return `z${toBase64Url(await pipe(json, new CompressionStream('deflate-raw')))}`;
}

export async function decodeFilter(encoded: string | null | undefined): Promise<unknown> {
  if (!encoded || encoded.length > MAX_ENCODED) return null;
  try {
    const kind = encoded[0];
    const bytes = fromBase64Url(encoded.slice(1));
    const json =
      kind === 'z' && typeof DecompressionStream !== 'undefined'
        ? await pipe(bytes, new DecompressionStream('deflate-raw'))
        : kind === 'j'
          ? bytes
          : null;
    if (!json || json.length > 200_000) return null;
    return JSON.parse(new TextDecoder().decode(json)) as unknown;
  } catch {
    return null;
  }
}
