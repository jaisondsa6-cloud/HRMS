import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceDayTone,
  getAttendanceCalendarMonth,
  getShiftAttendanceStatuses,
  shortAttendanceStatus
} from "../src/attendanceCalendar.js";

test("calendar month includes leap days and the correct weekday offset", () => {
  const calendar = getAttendanceCalendarMonth("2024-02");

  assert.equal(calendar.firstWeekday, 4);
  assert.equal(calendar.days.length, 29);
  assert.equal(calendar.days[0], "2024-02-01");
  assert.equal(calendar.days.at(-1), "2024-02-29");
});

test("calendar returns empty days for invalid month values", () => {
  assert.deepEqual(getAttendanceCalendarMonth("2026-13"), { firstWeekday: 0, days: [] });
  assert.deepEqual(getAttendanceCalendarMonth(""), { firstWeekday: 0, days: [] });
});

test("legacy attendance status is shown for both shifts", () => {
  assert.deepEqual(
    getShiftAttendanceStatuses({ status: "present" }),
    { morning: "present", evening: "present" }
  );
});

test("separate shift statuses are preserved and summarized by severity", () => {
  const statuses = getShiftAttendanceStatuses({
    status: "half_day",
    morning_status: "present",
    evening_status: "unpaid_leave"
  });

  assert.deepEqual(statuses, { morning: "present", evening: "unpaid_leave" });
  assert.equal(shortAttendanceStatus(statuses.evening), "UL");
  assert.equal(attendanceDayTone(statuses), "absent");
  assert.equal(attendanceDayTone({ morning: "", evening: "" }), "not-entered");
});
