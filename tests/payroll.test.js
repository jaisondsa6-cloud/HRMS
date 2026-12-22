import assert from "node:assert/strict";
import test from "node:test";
import { unpaidDaysFromAttendance } from "../src/payroll.js";

test("payroll preserves the legacy calculation for morning and evening attendance", () => {
  const unpaidDays = unpaidDaysFromAttendance([
    { morning_status: "absent", evening_status: "present" },
    { morning_status: "half_day", evening_status: "unpaid_leave" },
    { status: "absent" }
  ]);

  assert.equal(unpaidDays, 2.25);
});

test("payroll counts new daily absence as a full day and daily half day as half a day", () => {
  const unpaidDays = unpaidDaysFromAttendance([
    { status: "absent", morning_status: null, evening_status: null },
    { status: "unpaid_leave", morning_status: null, evening_status: null },
    { status: "half_day", morning_status: null, evening_status: null },
    { status: "present", morning_status: null, evening_status: null }
  ]);

  assert.equal(unpaidDays, 2.5);
});
