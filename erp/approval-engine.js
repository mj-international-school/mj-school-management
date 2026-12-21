export const APPROVAL_STATES = Object.freeze(["Pending","Approved","Rejected","Returned"]);
export function normalizeApprovalPolicy(value={}) {
  const amount = x => x === "" || x == null ? null : Number(x);
  const roles = Array.isArray(value.approverRoles) ? [...new Set(value.approverRoles.map(String).filter(Boolean))] : ["director"];
  return { enabled:value.enabled===true, module:String(value.module||""), transactionType:String(value.transactionType||""), approverRoles:roles.length?roles:["director"], minAmount:amount(value.minAmount), maxAmount:amount(value.maxAmount), steps:Math.max(1,Math.min(5,Number(value.steps)||1)), allowSelfApproval:value.allowSelfApproval===true };
}
export function policyMatches(policy, request) {
  const p=normalizeApprovalPolicy(policy), amount=Number(request?.amount||0);
  return p.enabled && p.module===String(request?.module||"") && p.transactionType===String(request?.transactionType||"") &&
    (p.minAmount==null || amount>=p.minAmount) && (p.maxAmount==null || amount<=p.maxAmount);
}
export function canApprove(policy, request, actor) {
  const p=normalizeApprovalPolicy(policy);
  return p.enabled && p.approverRoles.includes(String(actor?.role||"")) &&
    (p.allowSelfApproval || String(request?.requestedByUid||"")!==String(actor?.uid||"")) &&\n    !(request?.approvalHistory||[]).some(entry=>entry.decision==="Approved"&&String(entry.uid||"")===String(actor?.uid||""));
}
export function nextApprovalState(request, decision, actor, reason="", policy={}) {
  if (!["Approved","Rejected","Returned"].includes(decision)) throw new Error("Invalid approval decision.");
  if (request?.status!=="Pending") throw new Error("Only pending requests can be decided.");
  if (!actor?.uid) throw new Error("Approver identity is required.");
  if (decision!=="Approved" && !String(reason).trim()) throw new Error("A reason is required for rejection or return.");
  const p=normalizeApprovalPolicy(policy), history=[...(request.approvalHistory||[]),{decision,uid:actor.uid,role:actor.role||"",name:actor.name||"",at:new Date().toISOString(),reason:String(reason).trim()}];
  const stage=Number(request.approvalStage||0), finalStatus=decision==="Approved"&&stage+1<p.steps?"Pending":decision;
  return { status:finalStatus, approvalStage:decision==="Approved"&&finalStatus==="Pending"?stage+1:stage, approvalHistory:history, decisionByUid:actor.uid, decisionByRole:actor.role||"", decisionByName:actor.name||"", decisionAt:new Date().toISOString(), decisionReason:String(reason).trim() };
}
