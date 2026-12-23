// The network address a sign-in attempt is counted under (staff sign-in, AddressLimiter).
import net from "node:net";

const plain = (address) => { const a = String(address ?? "").trim(); return a.startsWith("::ffff:") && net.isIPv4(a.slice(7)) ? a.slice(7) : a; };

/**
 * socketAddress: who connected to the edge. forwarded: the X-Forwarded-For header as received. behindProxy: the hospital's own reverse proxy is the
 * only one that can connect. Then the last entry counts: the proxy wrote it itself; anything before it may come from the browser. An IPv6 visitor
 * counts by its /64 network, because one device can use any address in it.
 */
export function clientAddress(socketAddress, forwarded, behindProxy) {
  const seen = plain(socketAddress);
  if (!behindProxy) return seen;
  const hops = (Array.isArray(forwarded) ? forwarded.join(",") : String(forwarded ?? "")).split(",");
  const last = plain(hops[hops.length - 1]);
  if (!net.isIP(last)) return seen;
  return net.isIPv6(last) ? network64(last) : last;
}

function network64(address) {
  const [head, tail] = address.split("%")[0].toLowerCase().split("::");
  const left = head ? head.split(":") : [], right = tail === undefined ? [] : tail ? tail.split(":") : [];
  // An IPv4 ending (x:y::1.2.3.4) stands for two groups.
  const size = (parts) => parts.reduce((n, p) => n + (p.includes(".") ? 2 : 1), 0);
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - size(left) - size(right))).fill("0"), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":") + "::";
}
