// Cloudflare Worker reverse proxy (Option A) for message-instabox.xylozentech.com
// Routes:
//   /n8n*       -> InstaBox port 5678 (n8n UI & webhooks)
//   everything  -> InstaBox port 3000 (Dashboard + proxied /api/*)
// Preserves InstaBox free-tier auto-wake on incoming HTTPS requests.

export default {
  async fetch(request, env) {
    const dashboardUpstream =
      env.DASHBOARD_UPSTREAM ||
      "https://3000-agrmdp776jekg4udnfs6nu3kxu.instabox.tech";
    const n8nUpstream =
      env.N8N_UPSTREAM ||
      "https://5678-agrmdp776jekg4udnfs6nu3kxu.instabox.tech";

    const incomingUrl = new URL(request.url);
    const isN8n =
      incomingUrl.pathname === "/n8n" ||
      incomingUrl.pathname.startsWith("/n8n/");
    const upstreamBase = isN8n ? n8nUpstream : dashboardUpstream;

    const upstreamUrl = new URL(upstreamBase);
    upstreamUrl.pathname = incomingUrl.pathname;
    upstreamUrl.search = incomingUrl.search;

    const headers = new Headers(request.headers);
    headers.set("Host", upstreamUrl.host);
    headers.set("X-Forwarded-Host", incomingUrl.host);
    headers.set("X-Forwarded-Proto", incomingUrl.protocol.replace(":", ""));

    const upstreamRequest = new Request(upstreamUrl.toString(), {
      method: request.method,
      headers,
      body:
        request.method === "GET" || request.method === "HEAD"
          ? null
          : request.body,
      redirect: "manual",
    });

    const response = await fetch(upstreamRequest);
    const responseHeaders = new Headers(response.headers);

    const location = responseHeaders.get("Location");
    if (location && location.startsWith(upstreamBase)) {
      responseHeaders.set(
        "Location",
        location.replace(
          upstreamBase,
          `${incomingUrl.protocol}//${incomingUrl.host}`
        )
      );
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  },
};
