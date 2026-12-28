(() => {
  if (parent !== window) return;
  const ROUTE = "/_pi-roam/sign-in/tailscale/";

  const styles = document.createElement("link");
  styles.rel = "stylesheet";
  styles.href = `${ROUTE}sign-in.css`;
  document.head.append(styles);

  const mark = document.createElement("span");
  mark.className = "tailscale-mark";

  const button = document.createElement("a");
  button.className = "tailscale-button";
  button.href = ROUTE;
  button.append(mark, "Sign in with Tailscale");
  button.addEventListener("click", () => {
    const here = location.pathname + location.search;
    sessionStorage.setItem("ad.tailscale-idp.return", here);
  });

  const observer = new MutationObserver(() => {
    const heading = document.querySelector(".pi-roam-signed-out h1");
    if (heading === null) return;
    observer.disconnect();
    heading.after(button);
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
