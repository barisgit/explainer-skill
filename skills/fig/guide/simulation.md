# When the page computes the physics itself

Air round a body, heat through a board, the field in a motor: solve it live and let the reader reshape it. The solver and its drawing are yours, new for each subject; a `Sim` (`fig kit Sim`) brings Play, knobs, sliders, readouts and the stop when off screen. Read `interactive.md` too.

It serves a sentence, not a user of simulators, and stands where the explanation needs it: first, last, or small beside the text. A page that could compute its subject and sketches it instead has given up its best part. Take the smallest model that still shows the effect, and spend the rest on the picture; a curve through published measurements can be that model.

| The subject | Often enough |
|---|---|
| A formula or a few coupled equations | `at`, or `fig kit integrate` in `step` |
| A steady field (heat, static fields, stress) | A direct solve on a coarse grid when an input changes, nothing between |
| The same field under moving sources, linear | One solve per source at load, then their weighted sum each frame |
| Flow, waves, diffusion over time | Small fixed steps on a typed-array grid, several a frame |

**Make it answer the hand**

- Let the reader change the structure: draw out the tail, remove the heatsink, hold the rotor. The number that decides sits on the picture, with a mark where it began.
- Colour the quantity, and draw its path over it: streamlines, heat flow, flux lines. The scale stays fixed as the reader changes things, so colours compare.
- Exaggerate thin layers and slow time if it helps, and say so.

**Keep it smooth**

- Reuse arrays. Give a frame a time budget, about 8 ms, and run fewer steps on a slow device rather than fewer frames. Too slow in plain script: a coarser grid first, then a Worker, WebAssembly or WebGL.
- Time it while dragging, both running and paused. `draw` also runs on every move of a knob, between frames, so work put there runs many times.
- Drag every control to its ends and to odd corners, for minutes. Limit how fast the reader can deform things rather than let the numbers blow up.
- Open on a settled state, computed beforehand and imported if it takes more than a moment.

**Earn the trust**

- Keep the solver in a file of its own with no page in it, so a script can run it.
- Compare it with a published or exact result close to what the page shows, not only an easy case. Check what must balance: heat in against heat out.
- Tell the reader what was compared and how far off it was, what the model leaves out, and which to use: the trend, the comparison or the number.
- The text's numbers come from the same solver.
