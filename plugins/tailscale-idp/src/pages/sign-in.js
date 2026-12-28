(() => {
  const HANDLE = "ad.tailscale-idp.handle";
  const RETURN = "ad.tailscale-idp.return";
  const FAILED = "Tailscale sign-in failed. Go back to Pi and try again.";
  const { tokenKey } = document.body.dataset;

  function take(key) {
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return value;
  }

  function fail(message) {
    const status = document.getElementById("status");
    status.textContent = message;
    status.dataset.failed = "";
    document.getElementById("back").hidden = false;
  }

  async function post(path, body) {
    const headers = { "content-type": "application/json" };
    const token = localStorage.getItem(tokenKey);
    if (token !== null) headers.authorization = `Bearer ${token}`;
    const response = await fetch(path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    return response.json();
  }

  async function start(link) {
    const { error, url, handle } = await post("start", { link });
    if (error !== undefined) return fail(error);
    sessionStorage.setItem(HANDLE, handle);
    location.replace(url);
  }

  async function finish() {
    const { search } = location;
    history.replaceState(null, "", location.pathname);
    const handle = take(HANDLE) ?? "";
    const { error, token, open } = await post("callback", { search, handle });
    if (error !== undefined) return fail(error);
    const back = take(RETURN);
    if (token === undefined) return location.replace(open);
    localStorage.setItem(tokenKey, token);
    location.replace(location.origin + (back ?? open));
  }

  const page = location.pathname.split("/").at(-1);
  const run = page === "callback" ? finish() : start(page === "link");
  run.catch(() => fail(FAILED));
})();
