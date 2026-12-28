/* Points "Get the extension" at the store for the visitor's browser. */
(() => {
  const FIREFOX = "https://addons.mozilla.org/en-US/firefox/addon/wi-fi-connect-print/";
  const EDGE = "https://microsoftedge.microsoft.com/addons/detail/wifi-connect-print/jnnoepbnbceggomelmhelcnjdddbgecg";

  const link = document.getElementById("extension-link");
  const browser = navigator.userAgent;

  // Everything else keeps the Chrome Web Store link from the page. Brave, Opera and Vivaldi can use it too.
  if (/Firefox\//.test(browser)) link.href = FIREFOX;
  else if (/Edg\//.test(browser)) link.href = EDGE;
})();
