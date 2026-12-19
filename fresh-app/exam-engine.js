export function validateExamMark(mark = {}, students = []) {
  if (!mark.examName || !mark.className || !mark.admissionNo || !mark.subject) {
    return { ok: false, message: "Exam, class, admission number and subject are required." };
  }
  const student = students.find(x => String(x.admissionNo) === String(mark.admissionNo));
  if (!student) return { ok: false, message: "Select a valid student admission number." };
  if (String(student.className) !== String(mark.className)) {
    return { ok: false, message: "The selected student does not belong to this class." };
  }
  if (mark.studentName && String(mark.studentName).trim() !== String(student.studentName || "").trim()) {
    return { ok: false, message: "Student name does not match the selected admission number." };
  }
  const maximum = Number(mark.maxMarks), obtained = Number(mark.marks);
  if (!Number.isFinite(maximum) || maximum <= 0) return { ok: false, message: "Maximum marks must be greater than zero." };
  if (!Number.isFinite(obtained) || obtained < 0 || obtained > maximum) {
    return { ok: false, message: "Marks obtained must be between zero and maximum marks." };
  }
  return { ok: true, message: "" };
}
