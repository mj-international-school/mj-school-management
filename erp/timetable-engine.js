function normalized(value) {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function validateTimetableRows(rows = []) {
  const issues = [];
  const classSlots = new Set(), teacherSlots = new Set();
  const clean = rows.map(row => ({
    ...row,
    className: String(row.className ?? "").trim(),
    section: String(row.section ?? "A").trim(),
    day: String(row.day ?? "").trim(),
    period: Number(row.period),
    startTime: String(row.startTime ?? ""),
    endTime: String(row.endTime ?? ""),
    subject: String(row.subject ?? "").trim(),
    teacherId: String(row.teacherId ?? row.personId ?? "").trim()
  }));
  const validTime = value => /^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(value);
  for (const row of clean) {
    if (!row.className || !row.section || !row.day || !Number.isInteger(row.period) || row.period < 1 || !validTime(row.startTime) || !validTime(row.endTime) || row.endTime <= row.startTime || !row.subject || !row.teacherId) {
      issues.push({ code: "incomplete", message: "Complete every timetable row and ensure the end time is after the start time." });
      continue;
    }
    const classKey = [normalized(row.className), normalized(row.section), normalized(row.day), row.period].join("|");
    const teacherKey = [row.teacherId, normalized(row.day), row.period].join("|");
    if (classSlots.has(classKey)) issues.push({ code: "class-slot", message: "Class clash: " + row.className + " / " + row.section + " · " + row.day + " P" + row.period });
    if (teacherSlots.has(teacherKey)) issues.push({ code: "teacher-slot", message: "Teacher clash: " + (row.teacherName || row.teacherId) + " · " + row.day + " P" + row.period });
    for (const other of clean) {
      if (other === row || normalized(other.day) !== normalized(row.day) || !validTime(other.startTime) || !validTime(other.endTime) || row.startTime >= other.endTime || other.startTime >= row.endTime) continue;
      if (normalized(other.className) === normalized(row.className) && normalized(other.section || "A") === normalized(row.section || "A")) {
        issues.push({ code: "class-overlap", message: "Overlapping class periods: " + row.className + " / " + row.section + " · " + row.day });
        break;
      }
      if (String(other.teacherId || other.personId || "") === row.teacherId) {
        issues.push({ code: "teacher-overlap", message: "Teacher overlapping time: " + (row.teacherName || row.teacherId) + " · " + row.day });
        break;
      }
    }
    classSlots.add(classKey); teacherSlots.add(teacherKey);
  }
  return { ok: issues.length === 0, issues };
}
