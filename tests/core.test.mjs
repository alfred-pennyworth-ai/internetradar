import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import {
  normalizeTarget,
  inPrefix,
  publicIP,
  project,
  arc,
  readState,
  stateURL,
  parseMeasurement,
} from "../assets/core.mjs";
import { simplify, round } from "../scripts/lib.mjs";
test("target normalization and refusal of malformed hosts", () => {
  for (const [input, expected] of [
    ["HTTPS://Example.COM/path?q=1", "example.com"],
    ["example.com/path", "example.com"],
    ["1.1.1.1", "1.1.1.1"],
    ["[2001:4860::8888]", "2001:4860::8888"],
  ])
    assert.equal(normalizeTarget(input), expected);
  for (const input of [
    "bad host",
    "999.1.1.1",
    "-bad.example",
    "https://u:p@example.com",
    "javascript:evil",
    "a..com",
  ])
    assert.throws(() => normalizeTarget(input));
});
test("IPv4/IPv6 prefix boundaries and family separation", () => {
  assert.ok(inPrefix("195.66.224.1", "195.66.224.0/22"));
  assert.ok(!inPrefix("195.66.228.0", "195.66.224.0/22"));
  assert.ok(inPrefix("2001:7f8:4::123", "2001:7f8:4::/48"));
  assert.ok(!inPrefix("2001:7f8:5::1", "2001:7f8:4::/48"));
  assert.ok(inPrefix("::1", "::1/128"));
  assert.ok(!inPrefix("1.1.1.1", "::/0"));
  assert.ok(!inPrefix("invalid", "0.0.0.0/0"));
  for (const ip of [
    "10.1.1.1",
    "192.168.1.1",
    "127.0.0.1",
    "*",
    "::1",
    "fe80::1",
    "2001:db8::1",
    "100.64.0.1",
  ])
    assert.ok(!publicIP(ip));
  assert.ok(publicIP("1.1.1.1"));
  assert.ok(publicIP("2606:4700::1111"));
});
test("simplification preserves endpoints, bends and rounded precision", () => {
  assert.deepEqual(
    simplify(
      [
        [0, 0],
        [1, 0.01],
        [2, 0],
      ],
      0.05,
    ),
    [
      [0, 0],
      [2, 0],
    ],
  );
  assert.equal(
    simplify(
      [
        [0, 0],
        [1, 1],
        [2, 0],
      ],
      0.05,
    ).length,
    3,
  );
  assert.deepEqual(round([[1.23456, -5.67891]]), [[1.235, -5.679]]);
});
test("projection and great circle endpoints", () => {
  assert.deepEqual(project([0, 0]), [500, 250]);
  assert.deepEqual(project([-180, 90]), [0, 0]);
  const p = arc([0, 0], [90, 0]);
  assert.ok(Math.abs(p.at(-1)[0] - 90) < 1e-9);
  assert.ok(p.every((p) => p.every(Number.isFinite)));
});
test("URL state round trip including magic selectors", () => {
  const s = {
    target: "example.com",
    from: "Tokyo, JP",
    proto: "UDP",
    m: "abc123",
  };
  assert.deepEqual(readState(stateURL(s)), s);
  assert.equal(readState("?proto=invalid").proto, "ICMP");
});
test("real recorded Globalping MTR response preserves missing hops", async () => {
  const data = JSON.parse(
    await readFile(new URL("fixtures/globalping.json", import.meta.url)),
  );
  const p = parseMeasurement(data);
  assert.equal(data.status, "finished");
  assert.equal(p.probe.city, "London");
  assert.equal(p.hops.length, 13);
  assert.equal(p.hops[9].ip, null);
  assert.equal(p.hops[9].stats.loss, 100);
  assert.equal(p.hops[0].stats.avg, 0.3);
  assert.deepEqual(p.hops[0].asn, [16276]);
});
test("all local HTML assets and links stay relative", async () => {
  for (const file of ["index.html", "about.html"]) {
    const html = await readFile(file, "utf8");
    for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      assert.ok(!url.startsWith("/"), `${file}: ${url}`);
      if (!/^https?:/.test(url)) assert.ok(!url.includes(".."));
    }
  }
  for (const file of (await readdir("assets", {recursive: true})).filter(name => /\.(m?js|css)$/.test(name))) {
    const source = await readFile(`assets/${file}`, "utf8");
    assert.ok(!/fetch\(['"`]\//.test(source));
  }
});

test("malformed CIDRs are rejected", () => {
  for (const prefix of ["1.2.3.4/", "1.2.3.4", "/33", "a/24/8", "1.2.3.4/24/8", "1.2.3.4/ 24", "1.2.3.4/33"])
    assert.equal(inPrefix("1.2.3.4", prefix), false, prefix);
});
test("small closed rings retain valid closure near tolerance", () => {
  for (const size of [0.001, 0.039, 0.041, 0.06]) {
    const ring = [[0,0], [size,0], [size,size], [0,0]];
    const result = simplify(ring, 0.04);
    assert.ok(result.length >= 4);
    assert.deepEqual(result[0], result.at(-1));
  }
});
test("great circles handle identical, antimeridian and antipodal points", () => {
  for (const [a,b] of [[[12,30],[12,30]], [[179,0],[-179,0]], [[0,0],[180,0]], [[0,90],[0,-90]]]) {
    const points = arc(a,b);
    assert.ok(points.flat().every(Number.isFinite));
    assert.ok(Math.abs(points[0][1]-a[1]) < 1e-6);
    assert.ok(Math.abs(points.at(-1)[1]-b[1]) < 1e-6);
    if (Math.abs(b[1]) < 90) assert.ok(Math.abs(points.at(-1)[0]-b[0]) < 1e-6);
  }
  assert.ok(arc([0,0],[180,0]).some(p => Math.abs(p[0]) > 30));
  assert.ok(arc([179,0],[-179,0]).every(p => Math.abs(p[0]) >= 179));
});
test("missing measurement results produce a clear error", () => {
  for (const data of [null, {}, {results: []}, {results: [{}]}])
    assert.throws(() => parseMeasurement(data), /no probe results/);
  assert.equal(readState("?proto=tCp").proto, "TCP");
});
