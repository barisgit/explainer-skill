/* live: the kit's components in a host's own Preact app, with no pack and no iframe.
     import { FigScope, Plot, Question } from "@fig/core/live";
     import "@fig/core/live.css";
     <FigScope scheme="dark" tokens={{ "--accent": "#ff0055" }} onAnswer={(a) => save(a.name, a.value)}>
       <Plot option={...} label="Orders by hour" />
     </FigScope>
   Render every component inside a FigScope: its styles, colours and behaviour end there. Browser only: load this module on the
   client. Preact is the host's. live.css is unlayered, so a host's `button { ... }` does not beat it inside a scope; to let the
   host's own classes win there, import it into a layer: @import "@fig/core/live.css" layer(fig).
   A Chart draws once the host gives its ECharts: provideECharts(echarts); Plot needs none.
   What pack does for a page is not here: Markdown, math, code and Mermaid (see @fig/core/render), View and its links, looks,
   notes and the reply, and answers kept across a reload. Question names are unique on the whole page, as radio groups are. */
export * from "../components/index.ts";
export { createRecords } from "../records/index.ts";
export { provideECharts } from "./charts.ts";
export { FigScope, type FigScopeProps } from "./FigScope.tsx";
export { wireLinks } from "./links.ts";
export { Question } from "./question.tsx";
export { type FigLiveAnswer, wireQuestions } from "./questions.ts";
export { wireRecalls } from "./recalls.ts";
export { ensureFigRuntime, ensurePlots, wireSteppers } from "./runtime.ts";
