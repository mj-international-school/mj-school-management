// Custom fee heads and idempotent monthly invoice generation for M.J. International School.
export async function mountFeeManagement({ store, classes, onRefresh = () => {} }) {
  const ratesBox = document.getElementById("mj-fee-rates");
  if (!ratesBox) return;
  const esc = value => String(value ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const host = document.createElement("section");
  host.style.cssText = "border:1px solid #dce4ee;border-radius:10px;padding:12px;margin:10px 0";
  host.innerHTML = `
    <h4>Custom fee heads / अन्य शुल्क मद</h4>
    <p>Configure monthly, annual, term-wise and one-time charges. Monthly heads are generated once per student and month.</p>
    <form id="mj-head-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px">
      <label>Fee head name<input id="mj-head-name" maxlength="80" required placeholder="e.g. Transport Fee"></label>
      <label>Frequency<select id="mj-head-frequency"><option value="monthly">Monthly</option><option value="annual">Annual</option><option value="term">Term-wise</option><option value="one-time">One-time</option></select></label>
      <label>Applicable class<select id="mj-head-class"><option value="*">All classes</option>${classes.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select></label>
      <label>Amount (₹)<input id="mj-head-amount" type="number" min="0.01" max="1000000" step="0.01" required></label>
      <div style="align-self:end"><button class="action" type="submit">Save fee head</button></div>
    </form>
    <p id="mj-head-message" role="status"></p>
    <div id="mj-head-list"></div>
    <hr style="border:0;border-top:1px solid #e5eaf0;margin:14px 0">
    <h4>Generate monthly dues</h4>
    <p>Catch-up generation runs on Director sign-in and skips invoices already created for the same student, fee head and month.</p>
    <button type="button" class="action" id="mj-generate-monthly">Generate / check this month's dues</button>
    <span id="mj-generate-message" role="status"></span>
    <div style="margin-top:14px">
      <h4>Post annual / term / one-time charge</h4>
      <div class="grid">
        <label>Fee head<select id="mj-special-head"></select></label>
        <label>Period / session<input id="mj-special-period" maxlength="30" placeholder="e.g. 2026-27 or Term 1"></label>
      </div>
      <button type="button" class="secondary" id="mj-post-special">Generate selected charge</button>
      <span id="mj-special-message" role="status"></span>
    </div>`;
  ratesBox.parentElement.insertAdjacentElement("afterend", host);

  const $ = id => host.querySelector("#" + id);
  const msg = $("mj-head-message");
  let structure = {};
  let heads = [];
  async function load() {
    const rows = await store.list("schoolSettings");
    structure = rows.find(x => x.id === "feeStructure") || {};
    heads = Array.isArray(structure.feeHeads) ? structure.feeHeads : [];
    render();
  }
  function render() {
    $("mj-head-list").innerHTML = heads.length ? heads.map(h =>
      `<div style="padding:8px;border-bottom:1px solid #e5eaf0">${esc(h.name)} · ${esc(h.frequency)} · ${esc(h.className === "*" ? "All classes" : h.className)} · ₹${Number(h.amount).toFixed(2)}
      <button type="button" class="danger" data-remove-head="${esc(h.id)}">Remove</button></div>`).join("") : "<p>No custom fee heads configured.</p>";
    $("mj-special-head").innerHTML = '<option value="">Select a non-monthly fee head</option>' +
      heads.filter(h => h.frequency !== "monthly").map(h => `<option value="${esc(h.id)}">${esc(h.name)} · ${esc(h.frequency)}</option>`).join("");
    host.querySelectorAll("[data-remove-head]").forEach(button => button.addEventListener("click", async () => {
      heads = heads.filter(h => h.id !== button.getAttribute("data-remove-head"));
      await saveStructure();
    }));
  }
  async function saveStructure() {
    await store.put("schoolSettings", "feeStructure", {...structure, feeHeads: heads, updatedAt: new Date().toISOString()});
    render();
  }
  $("mj-head-form").addEventListener("submit", async event => {
    event.preventDefault();
    const name = $("mj-head-name").value.trim();
    const amount = Number($("mj-head-amount").value);
    if (!name || !Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
      msg.textContent = "Enter a fee head name and a valid amount."; return;
    }
    const frequency = $("mj-head-frequency").value;
    const className = $("mj-head-class").value;
    const id = "FH-" + name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,35) + "-" + frequency + "-" + (className === "*" ? "all" : encodeURIComponent(className));
    heads = [...heads.filter(h => h.id !== id), {id, name, amount, frequency, className, active:true}];
    msg.textContent = "Saving fee head…";
    try { await saveStructure(); $("mj-head-form").reset(); msg.textContent = "Fee head saved."; }
    catch (error) { msg.textContent = "Could not save fee head: " + error.message; }
  });

  // Use the school's fixed India time zone, regardless of the device's time zone.
  const today = () => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const date = values.year + "-" + values.month + "-" + values.day;
    return {date, month:date.slice(0,7), year:values.year};
  };
  const recordId = (period, adm, headId) => "INV-" + period.replace(/[^A-Za-z0-9-]/g,"-") + "-" + encodeURIComponent(String(adm)) + "-" + encodeURIComponent(headId);
  async function createCharge(student, head, period, dueDate, amount, existingIds) {
    const chargeAmount = Number(amount);
    if (!Number.isFinite(chargeAmount) || chargeAmount <= 0 || chargeAmount > 1000000) {
      throw new Error("A charge must have a valid amount greater than zero and no more than ₹10,00,000.");
    }
    const adm = String(student.admissionNo || student.adm || student.id || "").trim();
    if (!adm) return false;
    const id = recordId(period, adm, head.id);
    if (existingIds.has(id)) return false;
    const invoice = {
      id, adm, admissionNo: adm, className: student.className || student.sclass || student.class || "",
      studentName: student.studentName || student.name || "",
      feeHeadId: head.id, feeHeadName: head.name, frequency: head.frequency,
      month: head.frequency === "monthly" ? period : "",
      period, amount: chargeAmount, dueDate, invoiceNo: id, status: "unpaid",
      createdAt: new Date().toISOString()
    };
    // Prefer atomic create-if-absent so two Director sessions cannot create
    // the same invoice concurrently. Keep a safe fallback for older store adapters.
    const created = typeof store.putIfAbsent === "function"
      ? await store.putIfAbsent("charges", id, invoice)
      : (await store.put("charges", id, invoice), true);
    existingIds.add(id);
    return created;
  }
  async function generateMonthly() {
    const button = $("mj-generate-monthly");
    const output = $("mj-generate-message");
    button.disabled = true; output.textContent = "Checking students and fee settings…";
    try {
      const [students, charges, discounts] = await Promise.all([
        store.list("students"), store.list("charges"), store.list("discounts")
      ]);
      const d = today();
      const dueDate = d.month + "-01";
      const existingIds = new Set(charges.map(c => String(c.id)));
      const classFees = structure.classFees || {};
      const monthlyHeads = heads.filter(h => h.active !== false && h.frequency === "monthly");
      let made = 0, skipped = 0;
      for (const student of students) {
        if (student.activeStudent === "no" || student.active === false || student.status === "inactive") continue;
        const adm = String(student.admissionNo || student.adm || student.id || "").trim();
        const cls = student.className || student.sclass || student.class || "";
        if (!adm || !cls) continue;
        const start = String(student.feeStart || student.feeStartMonth || "").slice(0,7);
        if (start && start > d.month) continue;
        const discount = discounts.find(x => String(x.adm || x.admissionNo || x.studentId) === adm && (x.status === "active" || x.active === true));
        const tuition = Number(classFees[cls] || 0);
        const tuitionHead = {id:"monthly-tuition",name:"Monthly Tuition Fee",frequency:"monthly"};
        const dueExisting = charges.some(c => String(c.adm || c.admissionNo) === adm && c.month === d.month && (c.feeHeadId === tuitionHead.id || (!c.feeHeadId && /tuition|monthly/i.test(String(c.feeHeadName || c.category || "")))));
        if (tuition > 0) {
          let amount = tuition;
          if (discount) {
            const value = Number(discount.value ?? discount.discountValue ?? 0);
            if (Number.isFinite(value) && value > 0) {
              if (discount.type === "percent" || discount.discountType === "percent") {
                amount = Math.max(0, tuition - tuition * Math.min(value, 100) / 100);
              } else {
                amount = Math.max(0, tuition - Math.min(value, tuition));
              }
            }
          }
          if (dueExisting || charges.some(c => c.id === recordId(d.month,adm,tuitionHead.id))) skipped++;
          else if (amount > 0 && await createCharge(student,tuitionHead,d.month,dueDate,amount,existingIds)) made++;
        }
        for (const head of monthlyHeads) {
          if (head.className !== "*" && head.className !== cls) continue;
          if (charges.some(c => String(c.adm || c.admissionNo) === adm && c.month === d.month && c.feeHeadId === head.id) ||
              charges.some(c => c.id === recordId(d.month,adm,head.id))) { skipped++; continue; }
          if (await createCharge(student,head,d.month,dueDate,Number(head.amount),existingIds)) made++;
        }
      }
      output.textContent = `Completed for ${d.month}: ${made} invoice(s) created; ${skipped} already existed.`;
      await onRefresh();
    } catch (error) { output.textContent = "Generation failed: " + error.message; }
    finally { button.disabled = false; }
  }
  $("mj-generate-monthly").addEventListener("click", generateMonthly);

  $("mj-post-special").addEventListener("click", async () => {
    const output = $("mj-special-message");
    const head = heads.find(h => h.id === $("mj-special-head").value);
    const period = $("mj-special-period").value.trim();
    if (!head || head.active === false || !["annual", "term", "one-time"].includes(head.frequency) || !period) {
      output.textContent = "Select an active annual, term-wise or one-time fee head and enter its period/session."; return;
    }
    if (!Number.isFinite(Number(head.amount)) || Number(head.amount) <= 0 || Number(head.amount) > 1000000) {
      output.textContent = "This fee head has an invalid amount. Edit the fee head before generating charges."; return;
    }
    output.textContent = "Creating charges…";
    try {
      const students = await store.list("students");
      const charges = await store.list("charges");
      const existingIds = new Set(charges.map(c => String(c.id)));
      let made = 0, skipped = 0;
      for (const student of students) {
        if (student.activeStudent === "no" || student.active === false || student.status === "inactive") continue;
        const cls = student.className || student.sclass || student.class || "";
        if (head.className !== "*" && head.className !== cls) continue;
        const adm = String(student.admissionNo || student.adm || student.id || "").trim();
        if (!adm) continue;
        const key = head.frequency === "annual" ? period.replace(/[^0-9]/g,"").slice(0,4) || period : period;
        const id = recordId(key,adm,head.id);
        if (existingIds.has(id)) { skipped++; continue; }
        if (await createCharge(student,head,key,today().date,Number(head.amount),existingIds)) made++;
      }
      output.textContent = `Completed: ${made} charge(s) created; ${skipped} already existed.`;
      await onRefresh();
    } catch (error) { output.textContent = "Could not generate charges: " + error.message; }
  });

  await load();
  // Catch up once the Director opens the app; this is not a server-side background scheduler.
  await generateMonthly();
}
