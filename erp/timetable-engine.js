const DEFAULT_CAPS = Object.freeze({ activity: 2, yoga: 1, dance: 1 });

function normalized(value) {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function subjectKind(subject, subjects) {
  const name = normalized(subject);
  if (name.includes("yoga")) return "yoga";
  if (name.includes("dance")) return "dance";
  const metadata = subjects.find(item => normalized(item.name) === name);
  return normalized(metadata?.type) === "activity" ? "activity" : "";
}

export function validateTimetableRows(rows = [], options = {}) {
  const subjects = Array.isArray(options.subjects) ? options.subjects : [];
  const caps = {
    activity: Number.isFinite(Number(options.activityWeeklyCap)) ? Number(options.activityWeeklyCap) : DEFAULT_CAPS.activity,
    yoga: Number.isFinite(Number(options.yogaWeeklyCap)) ? Number(options.yogaWeeklyCap) : DEFAULT_CAPS.yoga,
    dance: Number.isFinite(Number(options.danceWeeklyCap)) ? Number(options.danceWeeklyCap) : DEFAULT_CAPS.dance
  };
  const issues = [];
  const classSlots = new Set(), teacherSlots = new Set(), weeklyCounts = new Map();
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
  for (const row of clean) {
    if (!row.className || !row.section || !row.day || !Number.isInteger(row.period) || row.period < 1 || !row.startTime || !row.endTime || row.endTime <= row.startTime || !row.subject || !row.teacherId) {
      issues.push({ code: "incomplete", message: "Complete every timetable row and ensure the end time is after the start time." });
      continue;
    }
    const classKey = [normalized(row.className), normalized(row.section), normalized(row.day), row.period].join("|");
    const teacherKey = [row.teacherId, normalized(row.day), row.period].join("|");
    if (classSlots.has(classKey)) issues.push({ code: "class-slot", message: "Class clash: " + row.className + " / " + row.section + " · " + row.day + " P" + row.period });
    if (teacherSlots.has(teacherKey)) issues.push({ code: "teacher-slot", message: "Teacher clash: " + (row.teacherName || row.teacherId) + " · " + row.day + " P" + row.period });
    for (const other of clean) {
      if (other === row || other.day !== row.day || row.startTime >= other.endTime || other.startTime >= row.endTime) continue;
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
    const kind = subjectKind(row.subject, subjects);
    if (kind) {
      const key = [normalized(row.className), normalized(row.section), kind].join("|");
      weeklyCounts.set(key, (weeklyCounts.get(key) || 0) + 1);
      if (weeklyCounts.get(key) > caps[kind]) {
        const label = kind === "activity" ? "Activity" : kind[0].toUpperCase() + kind.slice(1);
        issues.push({ code: "weekly-cap", message: label + " weekly maximum is " + caps[kind] + " period(s) for " + row.className + " / " + row.section + "." });
      }
    }
  }
  return { ok: issues.length === 0, issues, counts: Object.fromEntries(weeklyCounts), caps };
}
