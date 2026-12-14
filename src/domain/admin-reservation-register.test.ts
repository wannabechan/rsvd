import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAdminGuestEmail,
  filterAdminReservationUsers,
  identityFromAdminGuestInput,
  identityFromCatalogMember,
  isAdminGuestEmail,
  normalizeAdminGuestName,
} from "./admin-reservation-register.ts";
import type { AdminUser } from "./admin-user.ts";

describe("admin-reservation-register", () => {
  it("builds stable admin-guest emails from name + phone", () => {
    assert.equal(
      buildAdminGuestEmail("  김  민수  ", "010-1234-5678"),
      "admin-guest:김 민수:01012345678",
    );
    assert.equal(
      normalizeAdminGuestName("  김  민수  "),
      "김 민수",
    );
    assert.ok(isAdminGuestEmail("admin-guest:김 민수:01012345678"));
    assert.equal(isAdminGuestEmail("guest@example.com"), false);
  });

  it("builds identities for member and admin-guest paths", () => {
    const member = identityFromCatalogMember({
      id: "1",
      email: "Guest@Example.com",
      joinedAt: "2026-01-01",
      nickname: "민수",
      phone: "01012345678",
      grade: "user3",
    });
    assert.equal(member.source, "member");
    assert.equal(member.guestEmail, "guest@example.com");
    assert.equal(member.guestNickname, "민수");
    assert.equal(member.nameLocked, true);

    const guest = identityFromAdminGuestInput({
      name: "박서준",
      phone: "010-9876-5432",
    });
    assert.ok(guest);
    assert.equal(guest.source, "admin-guest");
    assert.equal(guest.guestEmail, "admin-guest:박서준:01098765432");
    assert.equal(guest.guestNickname, "박서준");
  });

  it("filters catalog users by nickname, email, and phone", () => {
    const users: AdminUser[] = [
      {
        id: "1",
        email: "a@example.com",
        joinedAt: "2026-01-01",
        nickname: "민수",
        phone: "01011112222",
        grade: "user3",
      },
      {
        id: "2",
        email: "b@example.com",
        joinedAt: "2026-01-01",
        nickname: "서준",
        phone: "01033334444",
        grade: "user2",
      },
    ];
    assert.equal(filterAdminReservationUsers(users, "민수").length, 1);
    assert.equal(filterAdminReservationUsers(users, "b@example").length, 1);
    assert.equal(filterAdminReservationUsers(users, "0103333").length, 1);
    assert.equal(filterAdminReservationUsers(users, "").length, 0);
    assert.equal(filterAdminReservationUsers(users, "민").length, 0);
    assert.equal(filterAdminReservationUsers(users, "01").length, 0);
  });
});
