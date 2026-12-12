(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const colours = ["#ffcf59", "#ff9d83", "#c2b0ff", "#8bdecf", "#ffb5d3", "#a2c5ff", "#f1eb8a", "#f1a976"];
  const readList = () => get("names").value.split(/[,\r\n]/).map(n => n.trim()).filter(Boolean);
  let names = readList();
  let picked = [];
  let angle = 0;
  let busy = false;
  let week = 0;
  let custom = false;

  function errorFor(list) {
    if (list.length < 2 || list.length > 8) return "Use between 2 and 8 names, or open the full wheel for a larger group.";
    if (list.some(n => Array.from(n).length > 18)) return "Keep each name to 18 characters or fewer.";
    if (new Set(list.map(n => n.normalize().toLowerCase())).size !== list.length) return "Use different names. Try an initial if two people share a name.";
    return "";
  }

  function drawIndex(length) {
    const value = new Uint32Array(1);
    const limit = 2 ** 32 - (2 ** 32 % length);
    do { crypto.getRandomValues(value); } while (value[0] >= limit);
    return value[0] % length;
  }

  function point(degrees, radius) {
    const rad = degrees * Math.PI / 180;
    return [250 + radius * Math.sin(rad), 250 - radius * Math.cos(rad)];
  }

  function addShape(tag, attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    get("sectors").appendChild(el);
    return el;
  }

  function draw() {
    const inc = 360 / names.length;
    get("sectors").replaceChildren();
    get("disk").setAttribute("aria-label", "Picker wheel with " + names.join(", "));
    names.forEach((_, i) => {
      const mid = i * inc;
      const a = point(mid - inc / 2, 208);
      const b = point(mid + inc / 2, 208);
      addShape("path", {
        d: "M250 250 L" + a.join(" ") + " A208 208 0 0 1 " + b.join(" ") + " Z",
        fill: colours[i], "stroke-width": 3
      });
    });
    names.forEach((name, i) => {
      const mid = i * inc;
      const [x, y] = point(mid, 131);
      const label = addShape("text", {
        x, y, stroke: "none", "text-anchor": "middle", "dominant-baseline": "central",
        transform: "rotate(" + (-angle) + " " + x + " " + y + ")"
      });
      const chars = Array.from(name);
      label.textContent = chars.length > 9 ? chars.slice(0, 8).join("") + "…" : name;
      if (label.getComputedTextLength?.() > 87) {
        label.setAttribute("textLength", 87);
        label.setAttribute("lengthAdjust", "spacingAndGlyphs");
      }
      if (picked.includes(i)) {
        const [cx, cy] = point(mid, 188);
        addShape("circle", { cx, cy, r: 11, fill: "#181f38", stroke: "none" });
        addShape("path", { d: "M" + (cx - 5) + " " + cy + "l4 4 7 -8", fill: "none", stroke: "#fff", "stroke-width": 3 });
      }
    });
  }

  function sync() {
    get("spin").disabled = busy || picked.length === names.length || !get("peopleBox").hidden;
    for (const id of ["edit", "once", "reset"]) get(id).disabled = busy;
    get("progress").hidden = !picked.length;
    get("history").textContent = "So far · " + picked.map(i => names[i]).join(" → ");
  }

  function restart() {
    picked = [];
    angle = 0;
    const disk = get("sectors");
    disk.style.transition = "none";
    disk.style.transform = "rotate(0deg)";
    draw();
    disk.getBoundingClientRect();
    disk.style.removeProperty("transition");
    get("status").textContent = names.length + (custom ? " names ready." : " example names ready. Try a spin.");
    sync();
  }

  function spin() {
    if (get("spin").disabled) return;
    const pool = names.map((_, i) => i).filter(i => !picked.includes(i));
    const win = pool[drawIndex(pool.length)];
    busy = true;
    sync();
    get("status").textContent = "Picking a name…";
    // The draw determines the destination. Animation only reveals it.
    angle += 1080 + (720 - 360 * win / names.length - angle % 360) % 360;
    get("sectors").style.transform = "rotate(" + angle + "deg)";
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      if (get("once").checked) picked.push(win);
      busy = false;
      draw();
      sync();
      const left = names.length - picked.length;
      get("status").textContent = names[win] + " gets this turn." +
        (!picked.length ? "" : !left ? " Everyone has had a go." : " " + left + " left this round.");
      if (document.activeElement === document.body) {
        get(left ? "spin" : "reset").focus({ preventScroll: true });
      }
      window.spinnitEvent?.("wheel_spin");
      if (!left) window.spinnitEvent?.("round_completed");
    }, reduced ? 0 : 1900);
  }

  function edit(show) {
    get("peopleBox").hidden = !show;
    get("edit").setAttribute("aria-expanded", String(show));
    get("names").value = names.join(", ");
    get("nameError").textContent = "";
    sync();
    if (show) {
      get("names").focus();
      get("names").select();
    } else get("edit").focus();
  }

  function preview() {
    get("week").textContent = "Week " + (week + 1);
    get("prev").disabled = week === 0;
    get("next").disabled = week === 3;
    document.querySelectorAll("#assignments dd").forEach((el, i) => {
      el.textContent = names[(i + week) % names.length];
    });
    get("preview-note").textContent = (custom ? "Your wheel" : "Example") + " · " + names.length +
      " people, 4 jobs. Each job moves one person along every week.";
    get("plan-link").textContent = custom ? "Plan with these names →" : "Make a chore rota →";
    get("transfer-hint").textContent = custom ? "Send only the names to the planner in this tab. You can change the jobs there." :
      "Edit the jobs, choose the dates and print or share your plan.";
  }

  get("edit").onclick = () => edit(get("peopleBox").hidden);
  get("cancel").onclick = () => edit(false);
  get("apply").onclick = () => {
    const updated = readList();
    const error = errorFor(updated);
    if (error) {
      get("nameError").textContent = error;
      get("names").focus();
      return;
    }
    if (JSON.stringify(updated) !== JSON.stringify(names)) {
      names = updated;
      custom = true;
      week = 0;
      restart();
      preview();
    }
    edit(false);
    get(get("spin").disabled ? "reset" : "spin").focus();
  };
  get("names").onkeydown = e => { if (e.key === "Escape") edit(false); };
  get("spin").onclick = spin;
  get("once").onchange = restart;
  get("reset").onclick = () => { restart(); get("spin").focus(); };
  get("prev").onclick = () => { week--; preview(); };
  get("next").onclick = () => { week++; preview(); };
  get("plan-link").onclick = e => {
    if (!custom || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    try { sessionStorage.setItem("spinnit.rota.pending.v1", JSON.stringify(names)); }
    catch { /* The planner also works with manually entered names. */ }
    location.assign("/tools/chore-wheel-generator.html#from-wheel");
  };
  get("controls").hidden = false;
  get("week-actions").hidden = false;
  draw();
  preview();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
})();
