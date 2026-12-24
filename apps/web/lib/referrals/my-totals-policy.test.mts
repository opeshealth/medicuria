/**
 * The referral proxy: a person's own totals can only be read, for one period.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {policy,upstreamRoute,scopedQuery} from "./proxy-policy.ts";

test("own referral totals: GET only, exactly from and to", () => {
 assert.equal(policy("GET","my-totals"),true);
 assert.equal(policy("POST","my-totals"),false);
 assert.equal(upstreamRoute("my-totals"),"/api/v1/referrals/my-totals");
 assert.equal(scopedQuery("GET",new URLSearchParams("from=2026-12-01T00:00:00Z&to=2026-12-19T00:00:00Z"),"my-totals")?.get("to"),"2026-12-19T00:00:00Z");
 assert.equal(scopedQuery("GET",new URLSearchParams("from=2026-12-01T00:00:00Z"),"my-totals"),null);
 assert.equal(scopedQuery("GET",new URLSearchParams("from=2026-12-01T00:00:00Z&to=2026-12-19T00:00:00Z&creator=x"),"my-totals"),null);
 assert.equal(scopedQuery("GET",new URLSearchParams("from=yesterday&to=2026-12-19T00:00:00Z"),"my-totals"),null);
});
