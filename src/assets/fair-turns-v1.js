(() => {
  "use strict";

  const secureRandom = typeof globalThis.crypto?.getRandomValues === "function";
  function readEntries(text) {
    const entries = text.split(/[,\r\n]/).map(s => s.trim()).filter(Boolean);
    const seen = new Set();
    for (const name of entries) {
      const key = name.normalize().toLowerCase().replace(/\s+/g, " ");
      if (seen.has(key)) {
        return { error: "“" + name + "” appears twice. Remove a duplicate or add initials to tell people apart." };
      }
      seen.add(key);
    }
    if (entries.length < 2) return { error: "Enter at least two different names or tasks." };
    return { entries };
  }

  function randomIndex(max) {
    if (!secureRandom) return Math.floor(Math.random() * max);
    const value = new Uint32Array(1);
    const limit = 2 ** 32 - (2 ** 32 % max);
    do { globalThis.crypto.getRandomValues(value); } while (value[0] >= limit);
    return value[0] % max;
  }

  function shuffle(entries, drawIndex) {
    for (let i = entries.length - 1; i > 0; i--) {
      const j = drawIndex(i + 1);
      [entries[i], entries[j]] = [entries[j], entries[i]];
    }
    return entries;
  }

  function emptyRound(round = 0) {
    return { round, order: [], picked: 0 };
  }

  // Shuffle exactly once per round. Subsequent picks only advance the cursor.
  function advance(current, text, drawIndex = randomIndex) {
    if (current.picked < current.order.length) {
      return { ...current, picked: current.picked + 1 };
    }
    const { entries, error } = readEntries(text);
    if (error) return { error };
    return { round: current.round + 1, order: shuffle(entries, drawIndex), picked: 1 };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { emptyRound, advance };
    return;
  }

  const byId = id => document.getElementById(id);
  const input = byId("rotationItems");
  const pick = byId("nextTurn");
  const reset = byId("reset");
  const list = byId("rotationOrder");
  const project = byId("project");
  const progress = byId("rotationProgress");
  const copy = byId("copyOrder");
  const share = byId("shareOrder");
  const fallback = byId("manualCopy");
  let rotation = emptyRound();
  let outputVersion = 0;

  function clearOutput() {
    // A pending clipboard operation must not bring back an earlier round’s text.
    outputVersion++;
    fallback.hidden = true;
    fallback.value = "";
    byId("copyNote").textContent = "";
  }

  function resetRound() {
    rotation = emptyRound(rotation.round);
    clearOutput();
    input.removeAttribute("aria-invalid");
    byId("listError").textContent = "";
    byId("rotationLabel").textContent = "First turn";
    byId("rotationResult").textContent = "Who’s first?";
    byId("rotationStatus").textContent = input.value.trim() ? "Ready to shuffle" : "Enter a list first";
    progress.value = 0;
    pick.disabled = false;
    pick.textContent = "Pick first";
    reset.disabled = project.disabled = copy.disabled = share.disabled = true;
    byId("listNote").hidden = true;
    byId("rotationPanel").hidden = true;
    byId("rotationReceipt").textContent = "";
    list.replaceChildren();
  }

  function showOrder({ round, order }) {
    byId("listNote").hidden = false;
    progress.max = order.length;
    reset.disabled = project.disabled = copy.disabled = share.disabled = false;
    byId("rotationPanel").hidden = false;
    const method = secureRandom ? "Web Crypto shuffle" : "Browser shuffle";
    byId("rotationReceipt").textContent =
      "Round " + round + " · " + new Date().toLocaleString() + " · " + method + " · One turn each";
    list.replaceChildren();
    for (const [i, item] of order.entries()) {
      const row = document.createElement("li");
      const number = document.createElement("small");
      const name = document.createElement("span");
      const state = document.createElement("small");
      number.textContent = (i + 1) + ".";
      name.dir = "auto";
      name.textContent = item;
      state.textContent = "Waiting";
      row.append(number, name, state);
      list.append(row);
    }
  }

  function nextTurn() {
    const next = advance(rotation, input.value);
    if (next.error) {
      input.setAttribute("aria-invalid", "true");
      byId("listError").textContent = next.error;
      input.focus();
      return;
    }
    rotation = next;
    const { round, picked, order } = rotation;
    if (picked === 1) showOrder(rotation);
    clearOutput();
    const index = picked - 1;
    const previous = list.children[index - 1];
    if (previous) {
      previous.removeAttribute("aria-current");
      previous.dataset.state = "done";
      previous.lastElementChild.textContent = "Picked";
    }
    const current = list.children[index];
    current.setAttribute("aria-current", "step");
    current.lastElementChild.textContent = "Now";
    if (list.children[index + 1]) list.children[index + 1].lastElementChild.textContent = "Next";
    byId("rotationResult").textContent = order[index];
    progress.value = picked;
    const remaining = order.length - picked;
    byId("rotationLabel").textContent = "Round " + round + " · Turn " + picked + " of " + order.length;
    byId("rotationStatus").textContent = remaining
      ? remaining + " left this round"
      : "Round complete. Everyone has had a turn.";
    pick.textContent = remaining ? "Pick next" : "Start next round";
    if (!remaining) window.spinnitEvent?.("round_completed");
  }

  function copyText() {
    const { order, picked } = rotation;
    const lines = order.map((name, i) => (i + 1) + ". " + name);
    return [
      "Fair rotation • Spinnit",
      byId("rotationReceipt").textContent,
      ...lines,
      "Current turn " + picked + " of " + order.length + " — " + order[picked - 1],
      byId("rotationStatus").textContent
    ].join("\n");
  }

  async function copyOrSelect(text, success) {
    clearOutput();
    const version = outputVersion;
    try {
      await navigator.clipboard.writeText(text);
      if (version === outputVersion) byId("copyNote").textContent = success;
    } catch {
      if (version !== outputVersion) return;
      fallback.value = text;
      fallback.hidden = false;
      byId("copyNote").textContent = "Use Copy on the selected text below.";
      fallback.focus();
      fallback.select();
    }
  }

  input.addEventListener("input", resetRound);
  byId("clearList").addEventListener("click", () => {
    input.value = "";
    resetRound();
    input.focus();
  });
  pick.addEventListener("click", nextTurn);
  pick.addEventListener("keydown", event => {
    if (event.repeat && event.key === "Enter") event.preventDefault();
  });
  reset.addEventListener("click", () => {
    resetRound();
    input.focus();
  });
  window.bindGlobalShortcut(event => {
    if (!event.repeat) nextTurn();
  });

  copy.addEventListener("click", () => {
    if (rotation.order.length) copyOrSelect(copyText(), "Rotation copied.");
  });
  share.addEventListener("click", async () => {
    if (!rotation.order.length) return;
    clearOutput();
    const version = outputVersion;
    const url = window.location.origin + window.location.pathname;
    const text = copyText();
    if (navigator.share) {
      try {
        await navigator.share({ title: "Fair rotation | Spinnit", text, url });
        return;
      } catch (error) {
        if (error.name === "AbortError" || version !== outputVersion) return;
      }
    }
    await copyOrSelect(text + "\n" + url, "Rotation and link copied. Paste them into a message.");
  });
  byId("copyEmbed").addEventListener("click", () => {
    const code = window.spinnitEmbedCode("/tools/fair-rotation-generator.html", "Fair rotation generator | Spinnit");
    copyOrSelect(code, "Embed code copied.");
  });

  project.addEventListener("click", () => {
    window.toggleSpinnitProjectorMode(project);
    project.setAttribute("aria-pressed", String(document.body.classList.contains("projector-mode")));
    pick.focus();
  });
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && document.body.classList.contains("projector-mode")) project.click();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && document.body.classList.contains("projector-mode")) project.click();
  });

  resetRound();
  document.querySelector(".ft-stage").hidden = false;
  document.querySelector(".ft-export").hidden = false;
})();
