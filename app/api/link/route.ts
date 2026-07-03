import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import os from "node:os";
import QRCode from "qrcode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Build a one-scan pairing link + QR for THIS box. The caller is already past
// the middleware auth gate (this route is not in PUBLIC_PREFIXES), so handing
// back a link that embeds the token is safe — only an authenticated session can
// ask.
//
// Two links come back:
//   appLink — battlestation://connect?url=…&token=…  (opens the installed app)
//   webLink — ${origin}/?token=…                     (browser/PWA fallback; the
//             middleware swaps the query token for a cookie on first load)
//
// Origin: whatever host the request arrived on — UNLESS that host is loopback
// (the desktop app's own window asking from 127.0.0.1). A phone can't reach
// loopback, so we substitute this machine's best reachable address: tailnet IP
// (100.64/10 — works from anywhere) over LAN IPv4 (same wifi only).

function isLoopbackHost(host: string): boolean {
  const h = host.split(":")[0].toLowerCase();
  return h === "" || h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

function isTailnetV4(ip: string): boolean {
  const m = ip.match(/^100\.(\d{1,3})\./);
  if (!m) return false;
  const b = Number(m[1]);
  return b >= 64 && b <= 127;
}

// Best non-loopback IPv4 for a phone to dial: tailnet wins (reachable off-LAN),
// then the first private LAN address.
function bestLocalIp(): { ip: string; tailnet: boolean } | null {
  const ifaces = os.networkInterfaces();
  let lan: string | null = null;
  for (const name of Object.keys(ifaces)) {
    for (const ni of ifaces[name] ?? []) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      if (isTailnetV4(ni.address)) return { ip: ni.address, tailnet: true };
      if (!lan) lan = ni.address;
    }
  }
  return lan ? { ip: lan, tailnet: false } : null;
}

function originFromRequest(req: NextRequest): { origin: string; tailnet: boolean; loopbackOnly: boolean } {
  const xfHost = (req.headers.get("x-forwarded-host") ?? "").split(",")[0].trim();
  const host = xfHost || req.headers.get("host") || req.nextUrl.host;
  const xfProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const proto =
    xfProto || (req.nextUrl.protocol ? req.nextUrl.protocol.replace(":", "") : "http");

  if (!isLoopbackHost(host)) {
    // Arrived on a real host (tailscale serve, LAN IP, tunnel) — that URL
    // demonstrably reaches this box, so use it verbatim.
    return { origin: `${proto}://${host}`, tailnet: false, loopbackOnly: false };
  }

  // Loopback caller (the desktop app's own window). Substitute an address a
  // phone can actually dial.
  const port = host.includes(":") ? host.split(":")[1] : process.env.PORT || "9119";
  const best = bestLocalIp();
  if (best) {
    return {
      origin: `http://${best.ip}:${port}`,
      tailnet: best.tailnet,
      loopbackOnly: false,
    };
  }
  return { origin: `http://127.0.0.1:${port}`, tailnet: false, loopbackOnly: true };
}

export async function GET(req: NextRequest) {
  const token = process.env.BATTLESTATION_TOKEN ?? "";
  const { origin, tailnet, loopbackOnly } = originFromRequest(req);

  // No token set → single-machine / loopback mode. A QR still helps (open on
  // the same box), but there's nothing to authenticate, so don't embed a token.
  const webLink = token ? `${origin}/?token=${encodeURIComponent(token)}` : origin;
  const appLink = `battlestation://connect?url=${encodeURIComponent(origin)}${
    token ? `&token=${encodeURIComponent(token)}` : ""
  }`;

  const qrOpts = {
    errorCorrectionLevel: "M" as const,
    margin: 2,
    width: 480,
    color: { dark: "#06201f", light: "#ffffff" },
  };
  let qrApp = "";
  let qrWeb = "";
  try {
    [qrApp, qrWeb] = await Promise.all([
      QRCode.toDataURL(appLink, qrOpts),
      QRCode.toDataURL(webLink, qrOpts),
    ]);
  } catch {
    return NextResponse.json({ error: "qr generation failed" }, { status: 500 });
  }

  // token is returned so Settings can offer a one-tap "Copy token" alongside
  // the QR. No new exposure: the links already embed it and this route is
  // behind the auth gate.
  return NextResponse.json({
    url: webLink,
    appLink,
    token,
    qr: qrWeb, // legacy field: older clients expect the web QR here
    qrApp,
    qrWeb,
    hasToken: Boolean(token),
    origin,
    tailnet,
    loopbackOnly,
  });
}
