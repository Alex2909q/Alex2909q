// nosniff для всіх відповідей API (статиці його додає public/_headers)
export async function onRequest(ctx) {
  const res = await ctx.next();
  if (res.headers.has('X-Content-Type-Options')) return res;
  const out = new Response(res.body, res);
  out.headers.set('X-Content-Type-Options', 'nosniff');
  return out;
}
