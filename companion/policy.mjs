import { isIP } from "node:net";
import { lookup } from "node:dns/promises";

export const port = 43131;

export function publicHost(value) {
  if (typeof value !== "string") throw Error("Invalid hostname.");
  const host = value.toLowerCase().trim();
  if (host.length > 253 || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host) ||
      host.split(".").some(part => part.length > 63 || part.startsWith("-") || part.endsWith("-")) ||
      isIP(host) || /\.(localhost|local|lan|internal|home|test|invalid|onion)$/.test(host))
    throw Error("Only public DNS hostnames are supported.");
  return host;
}

// Fail closed on non-global IPv4/IPv6 addresses before starting a navigation.
// IPv6 is restricted to global unicast; mapped IPv4, ULA and link-local fail.
export function publicAddress(address) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0 || b === 2)) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113));
  }
  if (isIP(address) !== 6) return false;
  return /^[23][0-9a-f]{3}:/i.test(address) && !/^2001:db8:/i.test(address);
}

export function validatedUrl(input, allowed) {
  if (typeof input !== "string" || input.length > 1000 || /[\r\n\t]/.test(input))
    throw Error("Enter a bounded HTTPS URL.");
  let url;
  try { url = new URL(input); } catch { throw Error("Enter an HTTPS URL."); }
  const host = publicHost(url.hostname);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !allowed.has(host) || url.search || url.hash)
    throw Error("The URL must use an allowlisted HTTPS hostname, default port, and no credentials, query or fragment.");
  return url;
}

export async function verifyDns(host, resolve = lookup) {
  const records = await resolve(host, { all: true, verbatim: true });
  if (!Array.isArray(records) || !records.length || records.some(r => !publicAddress(r.address)))
    throw Error("This hostname did not resolve exclusively to public internet addresses.");
}

export function allowedOrigin(value) {
  const origin = new URL(value);
  if (origin.origin !== value ||
      (origin.protocol !== "https:" &&
        !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname))) ||
      origin.username || origin.password)
    throw Error("Configure an exact HTTPS or loopback development origin.");
  return origin.origin;
}
