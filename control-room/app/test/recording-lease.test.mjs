import assert from "node:assert/strict";
import test from "node:test";
import {validRecordingLease} from "../lib/recording-lease.mjs";
test("recording lease rejects stale boot, expired and malformed authorizations",()=>{
 const bootNonce="a".repeat(64), context={screen:1,bootNonce,now:1000};
 const lease={version:1,screen:1,bootNonce,generation:"b".repeat(64),issuedAt:900,expiresAt:2000};
 assert.equal(validRecordingLease(lease,context),true);
 for(const bad of [null,"legacy",{...lease,bootNonce:"c".repeat(64)},{...lease,screen:2},{...lease,expiresAt:1000},{...lease,issuedAt:1001},{...lease,expiresAt:6000},{...lease,generation:""}]) assert.equal(validRecordingLease(bad,context),false);
});
