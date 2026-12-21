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
  const leaveImpact = calculateLeavePayrollImpact(person, leaveRows, leavePolicies, month);
  const leaveDates = new Set(leaveImpact.coveredDates);
  let late=0,half=0,absent=0,pendingVerification=0;
  for (const row of byDate.values()) {
    // A leave record confirmed as Taken is authoritative for that date. Ignore
    // conflicting attendance so payroll applies the leave policy exactly once.
    const isoDate = row.date.slice(0,4)+"-"+row.date.slice(4,6)+"-"+row.date.slice(6,8);
    if (leaveDates.has(isoDate)) continue;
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

  const leaveDeduction = money(daily * leaveImpact.unpaidLeaveDays);
  const deduction=money(attendanceDeduction+leaveDeduction+advanceRecovery);
  return {person,late,half,absent,pendingVerification,lateDeduction:lateDeductionDays,attendanceDeduction,leaveDaysTaken:leaveImpact.leaveDaysTaken,paidLeaveDays:leaveImpact.paidLeaveDays,unpaidLeaveDays:leaveImpact.unpaidLeaveDays,unconfiguredLeaveDays:leaveImpact.unconfiguredLeaveDays,leaveDeduction,advanceRecovery:money(advanceRecovery),deduction,net:money(Math.max(0,salary-deduction)),ruleId:rule.id||"",salaryDivisor:divisor};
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
  if (!/^(0[1-9]|1[0-2])\d{4}$/.test(String(month ?? ""))) throw new Error("Payroll month must be MMYYYY.");
  const staffId = String(person.staffId ?? person.id ?? "");
  const monthStart = month.slice(2) + "-" + month.slice(0,2) + "-01";
  const monthEnd = new Date(Date.UTC(Number(month.slice(2)), Number(month.slice(0,2)), 0)).toISOString().slice(0,10);
  const category = String(person.staffCategory ?? person.category ?? person.designation ?? "");
  const typeKeys = {Casual:"casualAllowance",Sick:"sickAllowance",Earned:"earnedAllowance",Other:"otherAllowance"};
  const matches = p => p.scope === "all" || (p.scope === "category" && String(p.staffCategory||"") === category) || (p.scope === "employee" && String(p.employeeId||"") === staffId);
  const policies = leavePolicies.filter(matches).sort((a,b) => (a.scope==="employee"?3:a.scope==="category"?2:1)-(b.scope==="employee"?3:b.scope==="category"?2:1));
  const earliestPolicyDate = policies.reduce((min,p)=>p.dateFrom&&p.dateFrom<min?p.dateFrom:min,"9999-12-31");
  const taken = leaveRows.filter(r => String(r.employeeId||"") === staffId && String(r.status||"").toLowerCase() === "taken" && r.fromDate && r.toDate && r.toDate >= earliestPolicyDate && r.fromDate <= monthEnd)
    .sort((a,b) => String(a.fromDate).localeCompare(String(b.fromDate)));
  let leaveDaysTaken=0,paidLeaveDays=0,unpaidLeaveDays=0,unconfiguredLeaveDays=0;
  const coveredDates=[];
  const usedByPolicy = new Map();
  const processedLeaveDates = new Set();
  for (const row of taken) {
    const first = new Date(row.fromDate+"T00:00:00Z");
    const last = new Date(row.toDate+"T00:00:00Z");
    for(let day=new Date(first);day<=last;day.setUTCDate(day.getUTCDate()+1)){
      const date=day.toISOString().slice(0,10);
      if(processedLeaveDates.has(date)) continue;
      processedLeaveDates.add(date);
      const isPayrollMonth=date>=monthStart&&date<=monthEnd;
      if(isPayrollMonth) coveredDates.push(date);
      const type=String(row.leaveType||"");
      if(type==="Unpaid"){if(isPayrollMonth){leaveDaysTaken++;unpaidLeaveDays++;}continue;}
      const key=typeKeys[type];
      const policy=key?policies.filter(p=>p.dateFrom&&p.dateTo&&date>=p.dateFrom&&date<=p.dateTo).at(-1):null;
      if(!policy){if(isPayrollMonth){leaveDaysTaken++;unconfiguredLeaveDays++;}continue;}
      const policyId=String(policy.id||leavePolicies.indexOf(policy)),bucket=policyId+":"+type;
      const used=usedByPolicy.get(bucket)||0,allowance=Math.max(0,finite(policy[key]));
      const paid=used<allowance;
      usedByPolicy.set(bucket,used+1);
      if(isPayrollMonth){leaveDaysTaken++;if(paid)paidLeaveDays++;else unpaidLeaveDays++;}
    }
  }
  return {leaveDaysTaken,paidLeaveDays,unpaidLeaveDays,unconfiguredLeaveDays,coveredDates};
}
