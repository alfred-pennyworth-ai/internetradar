export function ipNumber(ip) {
  if (ip.includes(".")) {
    const a = ip.split(".");
    if (a.length !== 4 || a.some((n) => !/^\d+$/.test(n) || +n > 255))
      throw Error("Invalid IP");
    return { bits: 32, value: a.reduce((v, n) => (v << 8n) + BigInt(n), 0n) };
  }
  let s = ip.toLowerCase();
  if (!/^[\da-f:]+$/.test(s) || s.split("::").length > 2)
    throw Error("Invalid IP");
  const parts = s.split("::"),
    left = parts[0] ? parts[0].split(":") : [],
    right = parts[1] ? parts[1].split(":") : [];
  if (parts.length === 2 && left.length + right.length >= 8)
    throw Error("Invalid IP");
  const a =
    parts.length === 2
      ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right]
      : left;
  if (a.length !== 8 || a.some((n) => !n || n.length > 4))
    throw Error("Invalid IP");
  return {
    bits: 128,
    value: a.reduce((v, n) => (v << 16n) + BigInt(`0x${n}`), 0n),
  };
}
export function inPrefix(ip, prefix) {
  try {
    if (typeof prefix !== "string" || !/^[^/]+\/\d+$/.test(prefix)) return false;
    const [net, size] = prefix.split("/"),
      a = ipNumber(ip),
      b = ipNumber(net),
      n = Number(size);
    if (a.bits !== b.bits || !Number.isInteger(n) || n < 0 || n > a.bits)
      return false;
    const shift = BigInt(a.bits - n);
    return a.value >> shift === b.value >> shift;
  } catch {
    return false;
  }
}
export function publicIP(ip) {
  try {
    const a = ipNumber(ip);
    return a.bits === 32
      ? ![
          "0.0.0.0/8",
          "10.0.0.0/8",
          "100.64.0.0/10",
          "127.0.0.0/8",
          "169.254.0.0/16",
          "172.16.0.0/12",
          "192.168.0.0/16",
          "192.0.0.0/24",
          "192.0.2.0/24",
          "198.18.0.0/15",
          "198.51.100.0/24",
          "203.0.113.0/24",
          "224.0.0.0/3",
        ].some((p) => inPrefix(ip, p))
      : inPrefix(ip, "2000::/3") && !inPrefix(ip, "2001:db8::/32");
  } catch {
    return false;
  }
}
export function normalizeTarget(input) {
  let s = input.trim();
  if (s.includes("://")) {
    const u = new URL(s);
    if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
      throw Error("Enter a hostname or IP");
    s = u.hostname;
  } else s = s.split(/[/?#]/)[0];
  s = s
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  try {
    ipNumber(s);
    return s;
  } catch {}
  if (
    s.length > 253 ||
    !s.includes(".") ||
    s
      .split(".")
      .some((p) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p)) ||
    /^[\d.]+$/.test(s)
  )
    throw Error("Enter a valid hostname or IP");
  return s;
}
export const project = ([lon, lat]) => [
  ((lon + 180) * 1000) / 360,
  ((90 - lat) * 500) / 180,
];
export function arc(a, b) {
  const rad = Math.PI / 180,
    vec = (p) => [
      Math.cos(p[1] * rad) * Math.cos(p[0] * rad),
      Math.cos(p[1] * rad) * Math.sin(p[0] * rad),
      Math.sin(p[1] * rad),
    ],
    u = vec(a),
    v = vec(b),
    omega = Math.acos(
      Math.max(
        -1,
        Math.min(
          1,
          u.reduce((s, x, i) => s + x * v[i], 0),
        ),
      ),
    );
  if (Math.PI - omega < 1e-7) {
    // An antipode has no unique great circle; choose a stable perpendicular.
    const axis = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const w = [u[1]*axis[2]-u[2]*axis[1], u[2]*axis[0]-u[0]*axis[2], u[0]*axis[1]-u[1]*axis[0]];
    const mid = [Math.atan2(w[1], w[0])/rad, Math.atan2(w[2], Math.hypot(w[0],w[1]))/rad];
    return [...arc(a, mid).slice(0, -1), ...arc(mid, b)];
  }
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40,
      s = Math.sin(omega),
      p =
        s < 1e-8
          ? u
          : u.map(
              (x, j) =>
                (Math.sin((1 - t) * omega) * x + Math.sin(t * omega) * v[j]) /
                s,
            );
    return [
      Math.atan2(p[1], p[0]) / rad,
      Math.atan2(p[2], Math.hypot(p[0], p[1])) / rad,
    ];
  });
}
export function readState(search) {
  const p = new URLSearchParams(search);
  return {
    target: p.get("target") || "example.com",
    from: p.get("from") || "London",
    proto: ["ICMP", "TCP", "UDP"].includes(p.get("proto")?.toUpperCase())
      ? p.get("proto").toUpperCase()
      : "ICMP",
    m: p.get("m") || "",
  };
}
export function stateURL(s) {
  return (
    "?" + new URLSearchParams(Object.entries(s).filter(([, v]) => v)).toString()
  );
}
export function parseMeasurement(data) {
  const entry = data?.results?.[0];
  if (!entry?.result) throw Error("Measurement has no probe results");
  return {
    probe: entry.probe,
    status: entry.result.status,
    hops: (entry.result.hops || []).map((h, i) => ({
      number: i + 1,
      ip: h.resolvedAddress,
      hostname: h.resolvedHostname,
      asn: h.asn || [],
      stats: h.stats || {},
      network: h.network || null,
    })),
  };
}
