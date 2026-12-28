import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isHttpError } from "@sveltejs/kit";
import { requirePullUpload } from "./pulls.ts";

const PULL = {
  id: "1700000000000000001",
  banner: "301",
  itemId: "11501",
  rank: 5,
  time: "2026-01-02 03:04:05",
};
const body = (over: object = {}, pull: object = {}): object => ({
  account: "u1",
  uid: "600000001",
  pulls: [PULL, { ...PULL, id: "2", ...pull }],
  ...over,
});

/** Refused with 400, and the message repeats nothing that was sent. */
function refuses(value: unknown, secret?: string) {
  assert.throws(
    () => requirePullUpload(value),
    (err: unknown) => {
      assert.ok(isHttpError(err, 400));
      if (secret) assert.ok(!err.body.message.includes(secret));
      return true;
    },
  );
}

describe("requirePullUpload", () => {
  it("accepts what the file reader returns", () => {
    const { uid, pulls } = requirePullUpload(body({}, { itemId: "" }));
    assert.equal(uid, "600000001");
    assert.deepEqual(pulls, [PULL, { ...PULL, id: "2", itemId: "" }]);
  });

  it("refuses a wish URL or its key in any field, or a field of its own", () => {
    for (const secret of [
      "https://public-operation-hk4e.example/gacha_info/api/getGachaLog?authkey=made%2Bup",
      "authkey=made%2Bup",
      "bWFkZSB1cCBrZXk=",
    ]) {
      for (const key of ["id", "banner", "itemId", "rank", "time"]) {
        refuses(body({}, { [key]: secret }), secret);
      }
      for (const key of ["uid", "pulls"])
        refuses(body({ [key]: secret }), secret);
      for (const key of ["authkey", "url", secret]) {
        refuses(body({ [key]: secret }), secret);
        refuses(body({}, { [key]: secret }), secret);
      }
      refuses(body({ pulls: [secret] }), secret);
      refuses(secret, secret);
    }
  });

  it("refuses values the tables can't hold", () => {
    for (const pull of [
      { id: 1 },
      { id: "9223372036854775808" },
      { banner: "400" },
      { banner: 301 },
      { itemId: "1000000000" },
      { rank: 2 },
      { rank: "5" },
      { time: "0000-01-01 00:00:00" },
      { time: "2026-02-30 00:00:00" },
      { uid: "600000002" },
    ]) {
      refuses(body({}, pull));
    }
    refuses(body({ uid: "12345" }));
    refuses(body({ uid: "1000000001" }));
    refuses(body({ uid: 600000001 }));
    refuses(body({ pulls: [] }));
  });
});
