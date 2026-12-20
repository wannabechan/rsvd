import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compareOwnerDayModalReservations,
  ownerDayModalDividerKind,
} from "./owner-day-modal.ts";

describe("owner day modal reservation order", () => {
  it("sorts by store name, then time, then nickname", () => {
    const rows = [
      {
        spaceName: "한옥",
        time: "18:00",
        guestNickname: "다온",
      },
      {
        spaceName: "나루",
        time: "19:00",
        guestNickname: "바로",
      },
      {
        spaceName: "나루",
        time: "18:00",
        guestNickname: "하늘",
      },
      {
        spaceName: "나루",
        time: "18:00",
        guestNickname: "가람",
      },
    ];
    const sorted = [...rows].sort(compareOwnerDayModalReservations);
    assert.deepEqual(
      sorted.map((row) => `${row.spaceName} ${row.time} ${row.guestNickname}`),
      [
        "나루 18:00 가람",
        "나루 18:00 하늘",
        "나루 19:00 바로",
        "한옥 18:00 다온",
      ],
    );
  });

  it("marks store-boundary dividers darker than within-store dividers", () => {
    assert.equal(ownerDayModalDividerKind(null, "나루"), null);
    assert.equal(ownerDayModalDividerKind("나루", "나루"), "within");
    assert.equal(ownerDayModalDividerKind("나루", "한옥"), "store");
  });
});
