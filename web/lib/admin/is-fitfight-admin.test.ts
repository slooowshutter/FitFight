import assert from "node:assert/strict";
import { test } from "node:test";
import { isFitFightAdmin } from "./is-fitfight-admin";

test("Marc's and Rad's Apple or Google sign-in emails are admin, in any case", () => {
    assert.equal(isFitFightAdmin({ emails: ["marc@marclamy.com"] }), true);
    assert.equal(isFitFightAdmin({ emails: ["radhika.kanaskar@gmail.com"] }), true);
    assert.equal(isFitFightAdmin({ emails: [" Marc@MarcLamy.com "] }), true);
    assert.equal(isFitFightAdmin({ emails: ["maya@example.com", "Radhika.Kanaskar@gmail.com"] }), true);
});

test("other emails and no email are not admin", () => {
    assert.equal(isFitFightAdmin({ emails: [] }), false);
    assert.equal(isFitFightAdmin({ emails: ["maya@example.com"] }), false);
    assert.equal(isFitFightAdmin({ emails: ["relay@privaterelay.appleid.com"] }), false);
    assert.equal(isFitFightAdmin({ emails: ["marc@marclamy.com.evil.example"] }), false);
});
