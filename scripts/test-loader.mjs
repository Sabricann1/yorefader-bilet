// ESM loader hook: redirects "@netlify/blobs" imports to our in-memory mock
// so local tests can exercise the real function code without live Blobs.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@netlify/blobs') {
    return {
      url: new URL('./blobs-mock.mjs', import.meta.url).href,
      shortCircuit: true,
    };
  }
  return nextResolve(specifier, context);
}
