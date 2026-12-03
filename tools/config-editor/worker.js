/** Static host for the Config Studio editor. All GitHub traffic happens in the browser. */
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
