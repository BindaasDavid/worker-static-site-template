// A tiny client-side router. Any path the server doesn't know returns
// index.html (SPA fallback), and this script decides what to show.
const pages = {
  "/": "<h1>Home</h1><p>This page and every route below come from one index.html.</p>",
  "/about": "<h1>About</h1><p>Reload this page: the Worker serves index.html and the router picks the route.</p>",
  "/resume": "<h1>Resume</h1><p>Try <code>/cv</code>: the Worker sends a 301 to this page.</p>",
};

function render() {
  const html = pages[location.pathname] ?? "<h1>Not found</h1><p>No route matches this path.</p>";
  document.getElementById("app").innerHTML = html;
  document.title = `${document.querySelector("h1")?.textContent ?? "Page"} | Worker static site template`;
}

document.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-link]");
  if (!link) return;
  event.preventDefault();
  history.pushState(null, "", link.getAttribute("href"));
  render();
});

window.addEventListener("popstate", render);
render();
