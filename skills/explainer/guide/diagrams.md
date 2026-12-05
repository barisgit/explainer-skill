# When the page has a diagram, map or image

- **A few words a node**, values on nodes and edges. Roles as colour: `:::info` the subject's own parts; `ok`, `warn`, `bad` what works, is at risk or fails; outside parts plain. Bold in a label needs a Markdown string: ``a["`**api**<br>2 ms`"]``.
- **Sized to be read.** Wider than tall on a first screen; a drawing wider than the text column goes in `<div class="wide">`, with `data-width="full"` for the whole window. Follow each edge in the screenshots, the phone's too; when one is hard to trace or the text is small, regroup or split.
- **Text and drawing share a screen.** A list or steps about a drawing's parts stands beside it and lights them (`.beside`, `data-ref`; `kit layouts`, `kit link`). Parts a table refers to carry number tags (`kit mermaid`).
- **A what-if over a drawing** is an `Explore` choice right above it whose `frame` returns `states` for part ids and a `readout` of one number and a few words, so the drawing stays on the first screen. The page's CSS draws each state, for example `[data-state="off"] { opacity: 0.3; }`: dim or outline rather than recolour, since role colours already mean something. Labels do not change with a state, so what the choice changes goes in the readout, not on the nodes.
- **Time is a drawing too.** A timeline is a `flowchart LR`, a node per date or period, its state as role colour.
- **A circuit** is a netlist (`kit schematic`), only the stage the section explains. A hierarchy is a `TreeDiagram` (`kit leaves`).
- **What these cannot draw** (a block diagram's summing junction, a phasor, a free-body sketch: the field's own notation) is inline SVG: a `viewBox` about 360 wide with 14-unit text, `currentColor` and the kit's tokens, each part a `<g data-ref>`.
- **Real images:** a photo, render, screenshot or datasheet crop of the actual thing, imported so it works offline, large enough to read, captioned with what it shows. Scans take `class="ink"` or `"paper"` (`kit theme`).
