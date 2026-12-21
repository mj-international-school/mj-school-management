export function calculatePayrollRow(person, attendanceRows = [], advances = [], month, rules = [], leaveRows = [], leavePolicies = []) {
  if (!/^(0[1-9]|1[0-2])\d{4}$/.test(String(month ?? ""))) throw new Error("Payroll month must be MMYYYY.");
  const staffId = String(person.staffId ?? person.id ?? "");
  if (!staffId) throw new Error("Staff ID is required.");
  const salary = Math.max(0, finite(person.salary));
  const category = String(person.staffCategory ?? person.category ?? person.designation ?? "");
  const monthStart = month.slice(2) + "-" + month.slice(0,2) + "-01";
  const monthEnd = new Date(Number(month.slice(2)), Number(month.slice(0,2)), 0).toISOString().slice(0,10);
  const eligible = rules.filter(r => r.enabled !== false && (!r.validFrom || r.validFrom <= monthEnd) && (!r.validTo || r.validTo >= monthStart) && (r.scope === "all" || (r.scope === "staff" && String(r.staffId) === staffId) || (r.scope === "category" && String(r.staffCategory) === category))).sort((a,b) => (a.scope === "staff" ? 3 : a.scope === "category" ? 2 : 1) - (b.scope === "staff" ? 3 : b.scope === "category" ? 2 : 1));
  const rule = eligible[eligible.length-1] || {};
  const exempt = ["Driver","Staff","Sweeper","Other Staff"].includes(category) && !eligible.length;
  const monthRows = attendanceRows.filter(x => {const d=String(x.date??"").replace(/-/g,"");return String(x.staffId??"")===staffId && /^\d{8}$/.test(d) && d.slice(4,6)+d.slice(0,4)===month}).map(x=>({...x,date:String(x.date??"").replace(/-/g,"")}));
  const byDate = new Map(); for (const row of monthRows) byDate.set(row.date,row);
  let late=0,half=0,absent=0,pendingVerification=0;
  for (const row of byDate.values()) {
    const unresolved=["Pending Verification","Attendance Incomplete","Missing Check-in – Pending Verification","Missing Check-out – Pending Verification","Verified with missing time"].includes(String(row.status||"")) || (row.entryType==="Proxy" && row.status!=="Verified");
    if(unresolved){pendingVerification++;continue}
    if(row.status==="Absent"){absent++;continue}
    const minutes=t=>{const m=/^(\d{2}):(\d{2})$/.exec(String(t||""));return m?Number(m[1])*60+Number(m[2]):null};
    const arrival=minutes(rule.arrivalTime||"09:30"),departure=minutes(rule.departureTime||"14:15"),checkIn=minutes(row.checkInTime),checkOut=minutes(row.checkOutTime);
    const lateMinutes=Math.max(0,finite(row.lateMinutes)|| (arrival!==null&&checkIn!==null?checkIn-arrival:0)),earlyMinutes=Math.max(0,finite(row.earlyMinutes)|| (departure!==null&&checkOut!==null?departure-checkOut:0));
    const halfThreshold=finite(rule.halfDayAfterMinutes)||60;
    if(!exempt && (lateMinutes>halfThreshold || earlyMinutes>halfThreshold)){half++;continue}
    if(row.status==="Half Day"){half++;continue}
    if(!exempt && (lateMinutes >= (finite(rule.lateThresholdMinutes)||15) || row.status==="Late"))late++;
  }
  const lateDeductionDays=exempt?0:Math.floor(late/(finite(rule.lateDeductAfter)||3))*(finite(rule.lateDeductDays)||1);
  const halfDeductionDays=half*(finite(rule.halfDayDeductionDays)||0.5);
  const absentDeductionDays=absent*(finite(rule.absentDeductionDays)||1);
  const divisor=finite(rule.salaryDivisor)||30,daily=salary/divisor;
  const attendanceDeduction=money(daily*(halfDeductionDays+absentDeductionDays+lateDeductionDays));
  const advanceBalance=advances.filter(x=>String(x.staffId??"")===staffId).reduce((sum,x)=>sum+Math.max(0,finite(x.amount)-finite(x.recoveredAmount)),0);
  const advanceRecovery=Math.min(advanceBalance,Math.max(0,finite(person.advanceRecoveryPerMonth)));

  const leaveImpact = calculateLeavePayrollImpact(person, leaveRows, leavePolicies, month);
  const leaveDeduction = money(daily * leaveImpact.unpaidLeaveDays);
  const deduction=money(attendanceDeduction+leaveDeduction+advanceRecovery);
  return {person,late,half,absent,pendingVerification,lateDeduction:lateDeductionDays,attendanceDeduction,leaveDaysTaken:leaveImpact.leaveDaysTaken,paidLeaveDays:leaveImpact.paidLeaveDays,unpaidLeaveDays:leaveImpact.unpaidLeaveDays,leaveDeduction,advanceRecovery:money(advanceRecovery),deduction,net:money(Math.max(0,salary-deduction)),ruleId:rule.id||"",salaryDivisor:divisor};
}
export function isPayrollLocked(status) { return status === "Approved" || status === "Paid"; }
function finite(value) { const n=Number(value); return Number.isFinite(n)?n:0; }
function money(value) { return Math.round((value+Number.EPSILON)*100)/100; }

/**
 * Only requests explicitly confirmed as Taken count. Approved or Not Taken
 * applications have no payroll impact. Paid leave allowance is applied over
 * each policy's inclusive validity range; days above the allowance are unpaid.
 */
export function calculateLeavePayrollImpact(person, leaveRows = [], leavePolicies = [], month) {
  if (!/^(0[1-9]|1[0-2])\\d{4}$/.test(String(month ?? ""))) throw new Error("Payroll month must be MMYYYY.");
  const staffId = String(person.staffId ?? person.id ?? "");
  const monthStart = month.slice(2) + "-" + month.slice(0,2) + "-01";
  const monthEnd = new Date(Date.UTC(Number(month.slice(2)), Number(month.slice(0,2)), 0)).toISOString().slice(0,10);
  const category = String(person.staffCategory ?? person.category ?? person.designation ?? "");
  const typeKeys = {Casual:"casualAllowance",Sick:"sickAllowance",Earned:"earnedAllowance",Other:"otherAllowance"};
  const applicable = p => p.scope === "all" || (p.scope === "category" && String(p.staffCategory||"") === category) || (p.scope === "employee" && String(p.employeeId||"") === staffId);
  const policies = leavePolicies.filter(p => applicable(p) && p.dateFrom && p.dateTo && p.dateFrom <= monthEnd && p.dateTo >= monthStart)
    .sort((a,b) => (a.scope==="employee"?3:a.scope==="category"?2:1)-(b.scope==="employee"?3:b.scope==="category"?2:1));
  const taken = leaveRows.filter(r => String(r.employeeId||"") === staffId && String(r.status||"").toLowerCase() === "taken" && r.fromDate && r.toDate && r.toDate >= monthStart && r.fromDate <= monthEnd)
    .sort((a,b) => String(a.fromDate).localeCompare(String(b.fromDate)));
  let leaveDaysTaken=0,paidLeaveDays=0,unpaidLeaveDays=0;
  const usedByPolicy = new Map();
  for (const row of taken) {
    const type = String(row.leaveType||"");
    const start = row.fromDate > monthStart ? row.fromDate : monthStart;
    const end = row.toDate < monthEnd ? row.toDate : monthEnd;
    const days = Math.floor((Date.parse(end+"T00:00:00Z")-Date.parse(start+"T00:00:00Z"))/86400000)+1;
    if (days <= 0) continue;
    leaveDaysTaken += days;
    if (type === "Unpaid") { unpaidLeaveDays += days; continue; }
    const key = typeKeys[type];
    if (!key) { unpaidLeaveDays += days; continue; }
    const policy = policies.filter(p => p.dateFrom <= row.toDate && p.dateTo >= row.fromDate).at(-1);
    if (!policy) { unpaidLeaveDays += days; continue; }
    const policyId = String(policy.id || leavePolicies.indexOf(policy));
    const allowance = Math.max(0, finite(policy[key]));
    const previouslyUsed = usedByPolicy.get(policyId+":"+type) || 0;
    const available = Math.max(0, allowance-previouslyUsed);
    const paid = Math.min(days, available);
    paidLeaveDays += paid;
    unpaidLeaveDays += days-paid;
    usedByPolicy.set(policyId+":"+type, previouslyUsed+days);
  }
  return {leaveDaysTaken,paidLeaveDays,unpaidLeaveDays};
}
