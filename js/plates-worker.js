/* Aeon — runs the deep-time plates (js/tectonics.js) off the page's thread, so the page stays
   responsive while a world is made (js/ui.js). Message in: { seed, f, planet } (planet: the settings, see tectonics.planetSettings). Messages out:
   { progress: 0..1 } now and then, and at the end { frame }: tectonics.lastFrame. */
"use strict";
self.window = self;
importScripts("rng.js", "hexsphere.js", "tectonics.js");
self.onmessage = function (e) {
  const TK = self.AEON.tectonics, ps = TK.planetSettings(e.data.seed, e.data.planet || null);
  const sim = TK.create(e.data.seed, Object.assign({ f: e.data.f }, TK.planetOpts(ps)));
  const total = (0 - sim.o.start) / sim.o.dt;
  while (!sim.done) {
    TK.step(sim);
    if (sim.steps % 5 === 0) self.postMessage({ progress: sim.steps / total });
  }
  const fr = TK.lastFrame(sim);
  self.postMessage({ frame: fr });
};
