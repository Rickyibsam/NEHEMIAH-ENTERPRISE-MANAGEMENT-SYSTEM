interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

const SUPABASE_ORIGIN = "https://qfrewglffsngskeyshnh.supabase.co";
const PROXY_PREFIX = "/supabase";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const incomingUrl = new URL(request.url);

    if (
      incomingUrl.pathname === PROXY_PREFIX ||
      incomingUrl.pathname.startsWith(PROXY_PREFIX + "/")
    ) {
      const upstreamUrl = new URL(SUPABASE_ORIGIN);
      upstreamUrl.pathname =
        incomingUrl.pathname.slice(PROXY_PREFIX.length) || "/";
      upstreamUrl.search = incomingUrl.search;

      const headers = new Headers(request.headers);
      headers.delete("host");

      const init: RequestInit = {
        method: request.method,
        headers,
        redirect: "manual",
      };

      if (request.method !== "GET" && request.method !== "HEAD") {
        init.body = request.body;
      }

      // Keep the Supabase API behind this Worker origin. This avoids requiring
      // browsers to connect directly to *.supabase.co, while preserving the
      // original method, headers, query string, and request body.
      return fetch(new Request(upstreamUrl.toString(), init));
    }

    return env.ASSETS.fetch(request);
  },
};
