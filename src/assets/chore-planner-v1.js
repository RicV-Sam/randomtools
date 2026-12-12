(() => {
  "use strict";

  const splitList = value => value.split(/[,\r\n]/).map(item => item.trim()).filter(Boolean);

  function peopleError(people) {
    if (people.length < 2) return "Add at least two people to share the chores.";
    const unique = new Set(people.map(name => name.normalize().toLowerCase()));
    return unique.size === people.length ? "" : "Give each person a different name. Try adding an initial.";
  }

  // The homepage transfers names once, only after a deliberate link click.
  function takeWheelNames(storage) {
    const key = "spinnit.rota.pending.v1";
    const raw = storage.getItem(key);
    storage.removeItem(key);
    const names = JSON.parse(raw);
    if (!Array.isArray(names) || names.length > 8 || names.some(name =>
      typeof name !== "string" || !name.trim() || name !== name.trim() ||
      Array.from(name).length > 18 || /[,\r\n]/.test(name)
    ) || peopleError(names)) return null;
    return names;
  }

  function shuffled(people) {
    const result = [...people];
    const value = new Uint32Array(1);
    for (let i = result.length - 1; i > 0; i--) {
      const bound = i + 1;
      const limit = 2 ** 32 - (2 ** 32 % bound);
      do { crypto.getRandomValues(value); } while (value[0] >= limit);
      const other = value[0] % bound;
      [result[i], result[other]] = [result[other], result[i]];
    }
    return result;
  }

  // Use calendar dates throughout. The original day returns after a shorter month.
  function periodDate(start, cadence, index) {
    if (!start) return null;
    const date = new Date(start + "T00:00:00Z");
    if (cadence === "Month") {
      const initialDay = date.getUTCDate();
      date.setUTCMonth(date.getUTCMonth() + index + 1, 0);
      date.setUTCDate(Math.min(initialDay, date.getUTCDate()));
    } else {
      date.setUTCDate(date.getUTCDate() + index * (cadence === "Week" ? 7 : 1));
    }
    return date;
  }

  const dateStyle = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC", day: "numeric", month: "short", year: "numeric"
  });

  function makePlan({ order, jobs, periods, cadence, start, absent, awayPeriod }) {
    const totals = order.map(() => 0);
    const rounds = Array.from({ length: periods }, (_, period) => {
      const date = periodDate(start, cadence, period);
      const label = cadence + " " + (period + 1) + (date ? " · " + dateStyle.format(date) : "");
      const away = period === awayPeriod ? order.indexOf(absent) : -1;
      const owners = jobs.map((_, i) => (i + period) % order.length);

      // The original counts differ by at most one. Cover in ascending workload
      // order, cycling through everyone available before assigning a second job.
      let cover = [];
      if (away !== -1) {
        const counts = order.map(() => 0);
        owners.forEach(index => counts[index]++);
        cover = order.map((_, i) => (i + period) % order.length)
          .filter(index => index !== away)
          .sort((a, b) => counts[a] - counts[b]);
      }
      let next = 0;
      const assignments = jobs.map((job, i) => {
        const covered = owners[i] === away;
        const holder = covered ? cover[next++ % cover.length] : owners[i];
        totals[holder]++;
        return { job, person: order[holder], covered };
      });
      return { label, absent: away === -1 ? "" : absent, assignments };
    });
    return { rounds, totals, order };
  }

  function planText(plan) {
    return plan.rounds.map(round => [
      round.label,
      ...(round.absent ? [round.absent + " is away"] : []),
      ...round.assignments.map(({ job, person, covered }) =>
        job + " — " + person + (covered ? " (covering " + round.absent + ")" : "")
      )
    ].join("\n")).join("\n\n");
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { splitList, peopleError, takeWheelNames, periodDate, makePlan, planText };
    return;
  }

  const get = id => document.getElementById("chore" + id);
  const editor = document.querySelector(".chore-editor");
  const presets = {
    flatmates: ["Alex, Sam, Jo, Chris", "Washing-up, Bins, Kitchen, Hoovering"],
    family: ["Mum, Dad, Sam, Riley", "Set table, Clear dishes, Feed pets, Fold laundry, Tidy living room"],
    office: ["Avery, Blake, Casey, Devon", "Coffee area, Meeting room, Plants, Shared fridge"]
  };
  const interval = { Day: "Daily", Week: "Weekly", Month: "Monthly" };
  let currentPlan = null;
  let startingOrder = null;

  function updatePeople() {
    const names = splitList(get("People").value);
    get("Away").replaceChildren(new Option("Nobody", ""));
    if (!peopleError(names)) {
      for (const person of names) get("Away").add(new Option(person, person));
    }
    get("When").disabled = true;
    startingOrder = null;
  }

  function updatePeriods() {
    const cadence = get("Cadence").value;
    const total = Number(get("Periods").value);
    const selected = get("When").selectedIndex;
    get("PeriodsLabel").textContent = cadence + "s to show";
    get("WhenLabel").textContent = "Which " + cadence.toLowerCase() + "?";
    get("When").replaceChildren();
    for (let i = 0; i < total; i++) get("When").add(new Option(cadence + " " + (i + 1), String(i)));
    if (selected >= total) get("Away").value = "";
    else if (selected >= 0) get("When").selectedIndex = selected;
    get("When").disabled = !get("Away").value;
  }

  function clearFeedback() {
    get("Feedback").textContent = "";
    get("Manual").value = "";
    get("Manual").hidden = true;
  }

  function invalidate() {
    currentPlan = null;
    clearFeedback();
    get("Error").textContent = "";
    get("TableWrap").replaceChildren();
    get("Actions").hidden = get("Receipt").hidden = true;
    get("Counts").textContent = get("Order").textContent = "";
    get("Kind").textContent = "Your rota";
    get("Result").textContent = "Ready to plan";
    get("Status").textContent = "Choose Generate rota to see assignments for these lists.";
  }

  function edited(event) {
    const field = event.target;
    if (!field.matches("input,select,textarea")) return;
    invalidate();
    get("Transfer").hidden = true;
    if (field === get("People")) updatePeople();
    if (field === get("RandomStart")) startingOrder = null;
    if (field === get("Periods") || field === get("Cadence")) updatePeriods();
    if (field === get("Away")) get("When").disabled = !field.value;
  }

  editor.addEventListener("input", edited);
  editor.addEventListener("change", edited);
  for (const button of editor.querySelectorAll("[data-example]")) {
    button.addEventListener("click", () => {
      const [people, tasks] = presets[button.dataset.example];
      get("People").value = people;
      get("Tasks").value = tasks;
      updatePeople();
      invalidate();
      get("Transfer").hidden = false;
      get("Transfer").textContent = button.textContent + " example loaded. You can edit both lists.";
    });
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function render(plan, cadence) {
    clearFeedback();
    const table = get("TableWrap");
    table.replaceChildren();
    for (const round of plan.rounds) {
      const block = document.createElement("section");
      block.append(element("h3", round.label));
      if (round.absent) block.append(element("p", round.absent + " is away."));
      const list = document.createElement("dl");
      for (const { job, person, covered } of round.assignments) {
        const row = document.createElement("div");
        const who = element("dd", person);
        if (covered) who.append(element("small", "Covering " + round.absent));
        row.append(element("dt", job), who);
        list.append(row);
      }
      block.append(list);
      table.append(block);
    }
    get("Kind").textContent = "Your rota";
    get("Result").textContent = interval[cadence] + " chore chart";
    get("Status").textContent = plan.order.length + " people · " + plan.rounds.length +
      " " + cadence.toLowerCase() + (plan.rounds.length === 1 ? "" : "s");
    get("Counts").textContent = plan.order.map((name, i) => name + " (" + plan.totals[i] + ")").join(" · ");
    get("Order").textContent = "Starting order: " + plan.order.join(" → ");
    get("Actions").hidden = get("Receipt").hidden = false;
    get("Result").focus();
  }

  function generate() {
    const people = splitList(get("People").value);
    const jobs = splitList(get("Tasks").value);
    const error = peopleError(people);
    if (error || !jobs.length || !get("StartDate").validity.valid) {
      invalidate();
      if (!error && jobs.length) get("Options").open = true;
      get("Error").textContent = error || (!jobs.length ? "Add at least one chore." : "Enter a valid start date or clear it.");
      get(error ? "People" : !jobs.length ? "Tasks" : "StartDate").focus();
      return;
    }
    const cadence = get("Cadence").value;
    if (!startingOrder) startingOrder = get("RandomStart").checked ? shuffled(people) : people;
    currentPlan = makePlan({
      order: startingOrder, jobs, cadence, periods: Number(get("Periods").value),
      start: get("StartDate").value, absent: get("Away").value, awayPeriod: Number(get("When").value)
    });
    get("Transfer").hidden = true;
    get("Error").textContent = "";
    render(currentPlan, cadence);
    window.spinnitEvent?.("rota_generated");
  }

  get("Generate").addEventListener("click", generate);
  window.bindGlobalShortcut?.(generate);

  async function copy(text, feedback, manual, plan) {
    manual.hidden = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (plan && plan !== currentPlan) return;
      feedback.textContent = "Copy the selected text below.";
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
      return;
    }
    if (plan) window.spinnitEvent?.("rota_copy_success");
    if (!plan || plan === currentPlan) feedback.textContent = plan ? "Rota copied." : "Embed code copied.";
  }

  function copyRota() {
    if (currentPlan) copy(planText(currentPlan), get("Feedback"), get("Manual"), currentPlan);
  }

  get("Copy").addEventListener("click", copyRota);
  get("Share").addEventListener("click", async () => {
    const plan = currentPlan;
    if (!plan) return;
    if (!navigator.share) return copyRota();
    try {
      await navigator.share({ title: "Chore rota", text: planText(plan) });
    } catch (error) {
      if (error.name !== "AbortError" && currentPlan === plan) {
        get("Feedback").textContent = "Sharing is unavailable here. Choose Copy rota instead.";
      }
    }
  });
  if (!navigator.share) get("Share").hidden = true;
  get("CopyEmbed").addEventListener("click", () => {
    const embed = window.spinnitEmbedCode("/tools/chore-wheel-generator.html", "Chore wheel generator · Spinnit");
    copy(embed, get("EmbedStatus"), get("EmbedText"));
  });
  get("Print").addEventListener("click", () => { if (currentPlan) window.print(); });
  window.addEventListener("beforeprint", () => {
    if (currentPlan) window.spinnitEvent?.("rota_print_opened");
  });

  function project(active) {
    document.body.classList.toggle("projector-mode", active);
    get("Project").setAttribute("aria-pressed", String(active));
    get("Project").textContent = active ? "Exit projector" : "Projector mode";
    if (active) get("Result").focus();
  }

  get("Project").addEventListener("click", () => {
    const active = !document.body.classList.contains("projector-mode");
    project(active);
    if (active) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen();
  });
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) project(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !document.fullscreenElement) project(false);
  });

  const today = new Date();
  today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  get("StartDate").value = today.toISOString().slice(0, 10);
  if (location.hash === "#from-wheel") {
    let pending;
    try { pending = takeWheelNames(sessionStorage); } catch { /* Storage may be blocked. */ }
    get("People").value = pending ? pending.join(", ") : "";
    invalidate();
    get("Transfer").textContent = pending
      ? "Names added from the wheel. Change the chores, then generate your rota."
      : "We couldn’t bring the names across. Enter them below to continue.";
    get("Transfer").hidden = false;
    try { history.replaceState(history.state, "", location.pathname + location.search); } catch { /* Optional. */ }
  }
  updatePeople();
  updatePeriods();
  editor.hidden = get("Embed").hidden = false;
})();
