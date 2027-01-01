# When the subject is a signal, circuit, field or control loop

The reader has seen the formula and cannot feel it. Give them the bench: turn something, watch everything that depends on it answer. Read `interactive.md` too.

| Subject | The reader drags | What answers together |
|---|---|---|
| Filter, resonance | The corner or the drive frequency, on the response | The curve, and the input with its output over it |
| AC circuit | A part's value, the frequency | Phasors turning and the waveforms they trace |
| Sampling | The signal's line in the spectrum | The samples, the wave they imply, the folded line |
| Control loop | The pole on the s-plane, the gain | Step response and margins |
| Switching converter | Duty, load | Switch node, inductor current, output, the path conducting now |
| Line, array, interference | The load, the spacing | Each travelling wave, their sum, its envelope |
| Modulation | Noise, bits per symbol | Constellation, waveform, errors counted |
| Digital timing | An edge | The setup and hold window, the violation marked |

- **Show the cause beside the effect.** The circuit or the geometry, the waveform, and the domain where the reason is visible (spectrum, phasor, s-plane). A quantity keeps one colour across all of them and in the formula.
- **Line up what shares an axis.** Waveforms stack on one time axis with one cursor through all of them, its values read where it crosses.
- **Move only what moves.** A periodic signal stands still, as on a triggered scope, while the cursor or the phasor runs. A wave in space travels. Say the slowdown ("1 µs takes 2 s").
- **Go past the edge.** Into aliasing, ringing, clipping, instability, discontinuous conduction. Mark where the edge is, and name presets for the regimes.
- **Ideal against real.** The ideal stays as a faint line behind what the part does, so the difference is a visible gap.
- **Compute it.** Solve the actual equations with real part values and units. Test the model at a case with a known answer: a matched load, DC, resonance. State what it leaves out.
- **The formula comes after the play**, short, with the term the reader just moved in its colour, and answers what they saw.
- **What can be heard should be**: a button that plays the tone, the beat, the alias.

Several plots, a phasor and a circuit can share one `Sim` canvas, so they move together; `lab` holds more parameters, presets and a trace. A circuit only looked at is a `schematic` fence (`fig kit schematic`). Fields: `fig kit field`, `fig kit heatmap`. Equations with no closed form: `fig kit integrate`.
