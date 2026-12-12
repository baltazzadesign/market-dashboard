import test from "node:test";
import assert from "node:assert/strict";
import { assess, barsOf, windowBar, numberOf } from "../lib/intraday";
import { GET } from "../app/api/market/ai-trading/route";
const bars = Array.from({ length: 60 }, (_, i) => ({
  minute: 540 + i,
  open: 100 + i,
  high: 101 + i,
  low: 99 + i,
  close: 101 + i,
  volume: i === 59 ? 100 : 10,
  amount: 1000 * (i + 1),
}));
const flow = {
  bid: 50,
  ask: 20,
  strength: 115,
  foreign: 200,
  institution: -30,
  personal: null,
  program: 50,
};
const market = { score: 66, fresh: true, regime: "강세" };
test("only completed, dated, valid and unique bars", () => {
  const b = {
    stck_bsop_date: "20261211",
    stck_cntg_hour: "091000",
    stck_oprc: "12",
    stck_prpr: "13",
    stck_hgpr: "15",
    stck_lwpr: "11",
    cntg_vol: "10",
  };
  assert.equal(
    barsOf(
      [
        b,
        b,
        { ...b, stck_cntg_hour: "091100" },
        { ...b, stck_bsop_date: "20261210" },
        { ...b, stck_cntg_hour: "090900", stck_hgpr: "5" },
      ],
      "2026-12-11",
      551,
    ).length,
    1,
  );
  assert.equal(numberOf(" "), null);
});
test("rolling volume and gap rejection", () => {
  assert.equal(windowBar(bars, 60)?.volume, 690);
  assert.equal(windowBar(bars.slice(1), 60), null);
  assert.equal(
    windowBar(
      bars.filter((x) => x.minute !== 597),
      5,
    ),
    null,
  );
  assert.equal(assess(bars, flow, market, 600).reference, 160);
});
test("stale, missing and risky markets block entry", () => {
  for (const r of [
    assess(bars, flow, market, 601),
    assess(bars, { ...flow, program: null }, market, 600),
    assess(bars, flow, { ...market, regime: "투매" }, 600),
    assess(bars, flow, { ...market, fresh: false }, 600),
    assess(bars, flow, { ...market, score: 34 }, 600),
  ]) {
    assert.equal(r.reference, null);
    assert.ok(r.blocked);
  }
});
test("anonymous requests never load quote data", async () =>
  assert.equal(
    (
      await GET(
        new Request("https://example.org/api/market/ai-trading?code=005930"),
      )
    ).status,
    401,
  ));
