export class BodyError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

// Buffers raw bytes before decoding so multi-byte UTF-8 split across chunks stays intact; aborted uploads reject with BodyError.
export async function readBody(req, limit = 64_000) {
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) throw new BodyError(413, 'payload_too_large');
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
  } catch (e) {
    if (e instanceof BodyError) throw e;
    throw new BodyError(400, 'body_aborted');
  }
  return Buffer.concat(chunks).toString('utf8');
}
