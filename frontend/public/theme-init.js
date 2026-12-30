(function () {
  try {
    var mode = localStorage.getItem("sightloom_theme_mode") || localStorage.getItem("sightloom_theme") || "dark";
    var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var isDark = mode === "system" ? prefersDark : mode === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    if (localStorage.getItem("sightloom_chart_surface") === "always-dark") {
      document.documentElement.classList.add("chart-always-dark");
    }
    var reduce = localStorage.getItem("sightloom_reduce_effects");
    var sysReduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce === "true" || (reduce == null && sysReduce)) {
      document.documentElement.classList.add("reduce-effects");
    }
  } catch (e) {}
})();
