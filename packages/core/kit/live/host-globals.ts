/* What the host had under the names the kit's scripts take, read before they load: runtime.ts imports this first. */

/** The host's own window.Plot (Observable Plot's script sets one), or undefined. */
export const hostPlot: object | undefined = window.Plot;

/** Tells kit/steps.ts not to auto-wire `[data-stepper]` elements outside FigScope when loaded by `@fig/core/live`. */
const liveHost = window as Window & { __figScopedSteps?: boolean };
liveHost.__figScopedSteps = true;
