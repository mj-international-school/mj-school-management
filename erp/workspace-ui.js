/* Shared structural workspace layer. Keeps module renderers and their business workflows intact. */
(() => {
  const shell = document.querySelector(".shell");
  const sidebar = document.querySelector("#sidebar");
  const nav = document.querySelector("#nav");
  const content = document.querySelector("#content");
  const pageTitle = document.querySelector("#pageTitle");
  if (!shell || !sidebar || !nav || !content) return;

  const search = document.createElement("label");
  search.className = "workspace-nav-search";
  search.innerHTML = '<span aria-hidden="true">⌕</span><input type="search" id="workspaceNavSearch" placeholder="Find a workspace…" autocomplete="off" aria-label="Find a workspace">';
  const navLabel = sidebar.querySelector(".side-label");
  if (navLabel) navLabel.insertAdjacentElement("afterend", search);

  const frame = document.createElement("div");
  frame.className = "workspace-context";
  frame.setAttribute("aria-live", "polite");
  frame.innerHTML = '<div class="workspace-context-path"><span>School workspace</span><span class="workspace-context-separator">/</span><b id="workspaceContextTitle">Overview</b></div><div class="workspace-context-session"><span class="workspace-live-dot"></span><span>Academic session 2026–27</span><span class="workspace-context-divider"></span><span id="workspaceContextRole">Signed in</span></div>';
  content.insertAdjacentElement("beforebegin", frame);

  const syncContext = () => {
    const name = pageTitle?.textContent?.trim() || "Overview";
    const target = document.querySelector("#workspaceContextTitle");
    if (target) target.textContent = name;
    const role = document.querySelector(".side-foot small");
    const roleTarget = document.querySelector("#workspaceContextRole");
    if (roleTarget && role) roleTarget.textContent = role.textContent.trim().split("·")[0].trim() || "Signed in";
    content.dataset.workspaceScreen = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const category = /fee|bill|payment|receipt|ledger|cash|income|expense|payroll|salary/i.test(name) ? "finance"
      : /attendance|leave|staff|human resources|employment/i.test(name) ? "people"
      : /exam|question bank|report card/i.test(name) ? "assessment"
      : /admission|student|parent/i.test(name) ? "students"
      : /inventory|supplier|vendor|sales|transport|library/i.test(name) ? "operations"
      : /setting|configuration|permission|account access|audit|validation|health|backup/i.test(name) ? "control"
      : /homework|classwork|assignment|academic|timetable|learning/i.test(name) ? "learning" : "general";
    content.dataset.workspaceCategory = category;
  };

  const filterNavigation = () => {
    const query = String(search.querySelector("input")?.value || "").trim().toLowerCase();
    nav.querySelectorAll(".nav-group").forEach(group => {
      const items = [...group.querySelectorAll(".nav-item")];
      let visible = 0;
      items.forEach(item => {
        const match = !query || item.textContent.toLowerCase().includes(query);
        item.hidden = !match;
        if (match) visible++;
      });
      group.hidden = visible === 0;
      if (query && visible) {
        group.classList.add("expanded");
        const submenu = group.querySelector(".nav-submenu");
        if (submenu) submenu.hidden = false;
      }
    });
    const home = nav.querySelector(".nav-home");
    if (home) home.hidden = !!query && !home.textContent.toLowerCase().includes(query);
  };
  search.querySelector("input").addEventListener("input", filterNavigation);
  const navObserver = new MutationObserver(filterNavigation);
  navObserver.observe(nav, { childList: true });
  nav.addEventListener("click", event => {
    if (event.target.closest("[data-name]")) {
      const input = search.querySelector("input");
      if (input) input.value = "";
      queueMicrotask(filterNavigation);
    }
  });

  const decorate = () => {
    syncContext();
    content.querySelectorAll(":scope > .module-head").forEach(head => {
      head.classList.add("erp-screen-toolbar");
      const copy = head.querySelector(":scope > div:first-child");
      if (copy) copy.classList.add("erp-screen-toolbar-copy");
    });
    content.querySelectorAll(":scope > .panel, :scope > .form-panel").forEach(panel => panel.classList.add("erp-workspace-panel"));
    content.querySelectorAll(":scope > .stats").forEach(stats => stats.classList.add("erp-workspace-metrics"));
    content.querySelectorAll(":scope > .panel, :scope > .form-panel").forEach((panel, index) => {
      panel.dataset.workspacePanel = String(index + 1);
      const heading = panel.querySelector(":scope > h2, :scope > h3");
      if (heading) heading.classList.add("workspace-panel-heading");
    });
    filterNavigation();
  };

  const observer = new MutationObserver(() => {
    if (content.dataset.workspaceDecorating === "1") return;
    content.dataset.workspaceDecorating = "1";
    queueMicrotask(() => {
      decorate();
      delete content.dataset.workspaceDecorating;
    });
  });
  observer.observe(content, { childList: true, subtree: false });
  const titleObserver = new MutationObserver(syncContext);
  if (pageTitle) titleObserver.observe(pageTitle, { childList: true, characterData: true, subtree: true });
  decorate();
})();