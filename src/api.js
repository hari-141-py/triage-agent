// Adds ?pipeline=<id> to every build-related API call so each view targets the chosen pipeline.
let pid = null;
export const setPipeline = (p) => { pid = p; };
const orig = window.fetch.bind(window);
window.fetch = (input, init) => {
  if (typeof input === "string" && input.startsWith("/api/") && !input.startsWith("/api/pipelines") && pid) {
    input += (input.includes("?") ? "&" : "?") + "pipeline=" + encodeURIComponent(pid);
  }
  return orig(input, init);
};
