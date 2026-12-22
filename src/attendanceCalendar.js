const STATUS_ABBREVIATIONS = {
  present: "P",
  absent: "A",
  unpaid_leave: "UL",
  paid_leave: "PL",
  half_day: "HD",
  weekly_off: "WO",
  holiday: "H"
};

const STATUS_LABELS = {
  present: "Present",
  absent: "Absent",
  unpaid_leave: "Unpaid leave",
  paid_leave: "Paid leave",
  half_day: "Half day",
  weekly_off: "Weekly off",
  holiday: "Holiday"
};

export function getAttendanceCalendarMonth(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(month || "");
  if (!match) return { firstWeekday: 0, days: [] };

  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) return { firstWeekday: 0, days: [] };

  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const dayCount = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const days = Array.from({ length: dayCount }, (_, index) =>
    `${month}-${String(index + 1).padStart(2, "0")}`
  );

  return { firstWeekday, days };
}

export function getShiftAttendanceStatuses(record) {
  if (!record) return { morning: "", evening: "" };

  const hasShiftStatuses = Boolean(record.morning_status || record.evening_status);
  if (!hasShiftStatuses) {
    const legacyStatus = record.status || "";
    return { morning: legacyStatus, evening: legacyStatus };
  }

  return {
    morning: record.morning_status || "",
    evening: record.evening_status || ""
  };
}

export function getAttendanceDayStatus(record) {
  if (!record) return "";
  if (record.status) return record.status;
  const statuses = [record.morning_status, record.evening_status].filter(Boolean);
  if (!statuses.length) return "";
  return statuses.every(status => status === statuses[0]) ? statuses[0] : "half_day";
}

export function shortAttendanceStatus(status) {
  return STATUS_ABBREVIATIONS[status] || (status ? status.slice(0, 2).toUpperCase() : "—");
}

export function attendanceStatusLabel(status) {
  return STATUS_LABELS[status] || (status ? status.replaceAll("_", " ") : "Not entered");
}

export function matchesAttendanceFilter(status, filter) {
  if (filter === "all") return true;
  if (filter === "not_entered") return !status;
  return status === filter;
}

export function attendanceDayTone(status) {
  if (!status) return "not-entered";
  if (status === "absent" || status === "unpaid_leave") return "absent";
  if (status === "half_day") return "half-day";
  if (status === "present") return "present";
  return "other";
}
