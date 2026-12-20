import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampPartySizeWithRsvClubMax,
  collectLinkedRsvClubSpaceIds,
  createDefaultRsvClubIntegrationSettings,
  filterAvailableRsvClubSpaceOptions,
  formatRsvClubSyncedGuestName,
  parseRsvClubIntegrationSettings,
  parseRsvClubSpaceOptions,
  RSV_CLUB_INTEGRATION_DEFAULT_ENABLED,
  RSV_CLUB_INTEGRATION_CONFIRM_DISABLE,
  formatRsvClubReservationSyncError,
  sortRsvClubSpaceOptions,
  summarizeRsvClubReservationSyncCause,
} from "./rsvclub-integration.ts";

describe("rsvclub-integration settings", () => {
  it("defaults to off", () => {
    assert.equal(RSV_CLUB_INTEGRATION_DEFAULT_ENABLED, false);
    assert.equal(createDefaultRsvClubIntegrationSettings().enabled, false);
    assert.equal(parseRsvClubIntegrationSettings(null).enabled, false);
    assert.equal(parseRsvClubIntegrationSettings({}).enabled, false);
  });

  it("parses enabled true only when explicitly true", () => {
    assert.equal(
      parseRsvClubIntegrationSettings({
        enabled: true,
        updatedAt: "2026-12-14T00:00:00.000Z",
      }).enabled,
      true,
    );
    assert.equal(
      parseRsvClubIntegrationSettings({ enabled: "true" }).enabled,
      false,
    );
  });

  it("disable confirm mentions per-store cascade", () => {
    assert.match(RSV_CLUB_INTEGRATION_CONFIRM_DISABLE, /매장별 연동/);
  });

  it("sorts and parses club space options in Korean order", () => {
    const sorted = sortRsvClubSpaceOptions([
      { id: "2", name: "하나" },
      { id: "1", name: "가나" },
      { id: "3", name: "다가" },
    ]);
    assert.deepEqual(
      sorted.map((row) => row.name),
      ["가나", "다가", "하나"],
    );
    assert.deepEqual(
      parseRsvClubSpaceOptions([
        { id: "2", name: "하나" },
        { id: "", name: "무시" },
        { id: "1", name: "가나" },
      ]),
      [
        { id: "1", name: "가나" },
        { id: "2", name: "하나" },
      ],
    );
  });

  it("formats Club guest name with | rsvd. suffix", () => {
    assert.equal(formatRsvClubSyncedGuestName("민수"), "민수 | rsvd.");
    assert.equal(formatRsvClubSyncedGuestName("민수 | rsvd."), "민수 | rsvd.");
  });

  it("clamps party size to Club max capacity", () => {
    assert.deepEqual(clampPartySizeWithRsvClubMax(1, 8, 4), {
      minPartySize: 1,
      maxPartySize: 4,
    });
    assert.deepEqual(clampPartySizeWithRsvClubMax(1, 3, 0), {
      minPartySize: 1,
      maxPartySize: 3,
    });
  });

  it("parses Club capacity on space options", () => {
    assert.deepEqual(
      parseRsvClubSpaceOptions([
        { id: "1", name: "가나", minCapacity: 2, maxCapacity: 6 },
      ]),
      [{ id: "1", name: "가나", minCapacity: 2, maxCapacity: 6 }],
    );
  });

  it("parses Club reservationLeadDays on space options", () => {
    assert.deepEqual(
      parseRsvClubSpaceOptions([
        { id: "1", name: "가나", reservationLeadDays: 5 },
      ]),
      [{ id: "1", name: "가나", reservationLeadDays: 5 }],
    );
  });

  it("hides club spaces already linked on other RSVD stores", () => {
    const linked = collectLinkedRsvClubSpaceIds(
      [
        {
          id: "a",
          rsvClubIntegrationEnabled: true,
          rsvClubSpaceId: "club-1",
        },
        {
          id: "b",
          rsvClubIntegrationEnabled: false,
          rsvClubSpaceId: "club-2",
        },
        {
          id: "c",
          rsvClubIntegrationEnabled: true,
          rsvClubSpaceId: "club-3",
        },
      ],
      "a",
    );
    assert.deepEqual([...linked].sort(), ["club-3"]);
    assert.deepEqual(
      filterAvailableRsvClubSpaceOptions(
        [
          { id: "club-1", name: "하나" },
          { id: "club-3", name: "셋" },
          { id: "club-9", name: "아홉" },
        ],
        linked,
      ),
      [
        { id: "club-1", name: "하나" },
        { id: "club-9", name: "아홉" },
      ],
    );
  });

  it("formats reservation sync errors with a cause summary", () => {
    assert.equal(
      formatRsvClubReservationSyncError("해당 시간이 마감됨"),
      "RSV Club 예약 연동에 실패했습니다. (해당 시간이 마감됨) 잠시 후 다시 시도해 주세요.",
    );
    assert.equal(
      summarizeRsvClubReservationSyncCause({ timedOut: true }),
      "응답 시간 초과",
    );
    assert.equal(
      summarizeRsvClubReservationSyncCause({
        status: 409,
        clubError: "sold_out",
      }),
      "해당 시간이 마감됨",
    );
    assert.equal(
      summarizeRsvClubReservationSyncCause({
        status: 400,
        clubError: "연락처를 확인해 주세요",
      }),
      "연락처를 확인해 주세요",
    );
  });
});
