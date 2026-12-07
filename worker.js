// Cloudflare Worker: static app from [assets], plus the one API route.
import { productResponse } from './api/product.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/product') {
      const { status, json } = await productResponse(url.searchParams.get('url'));
      return Response.json(json, { status });
    }
    return env.ASSETS.fetch(request);
  },
};
