(() => {
  const search = document.getElementById("tool-query");
  const status = document.getElementById("found");
  const groups = Array.from(document.querySelectorAll(".directory-group"));
  const tools = [...document.querySelectorAll(".tool-list a")];
  const aliases = {
    "/tools/chore-wheel-generator.html": "chores chore planner schedule flatmate roommate household cleaning rota chart weekly family",
    "/tools/fair-rotation-generator.html": "take turns rotation turn order name picker without repeats",
    "/": "spin names wheel random name picker",
    "/tools/penalty-shootout-generator.html": "football soccer penalties shootout simulator"
  };
  const entries = tools.map(link => ({
    link,
    words: [link.textContent, link.closest("section").querySelector("h2").textContent,
      aliases[link.pathname] || ""].join(" ").toLowerCase()
  }));

  function filter() {
    const query = search.value.toLowerCase().trim();
    const tokens = query.split(/\s+/);
    let count = 0;
    for (const { link, words } of entries) {
      link.hidden = !tokens.every(token => words.includes(token));
      if (!link.hidden) count++;
    }
    groups.forEach(group => { group.hidden = !group.querySelector("a:not([hidden])"); });
    document.querySelector(".directory-featured").hidden = Boolean(query);
    document.querySelector(".tool-faq").hidden = Boolean(query);
    status.textContent = !query ? "" : count ? count + (count === 1 ? " match" : " matches") :
      "No matches. Try a shorter word or clear the search.";
  }

  search.addEventListener("input", filter);
  document.getElementById("clear-search").addEventListener("click", () => {
    search.value = "";
    filter();
    search.focus();
  });
  document.querySelector(".lookup").hidden = false;
  filter();
})();
