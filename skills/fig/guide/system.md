# When the subject is a whole system, project or codebase

The risk is a census: every part given a row, a status and a view, and the reader left to assemble the picture. Draw it for them.

- **One map is the first screen.** The whole in one drawing: each part a node with its name and its job or size in a few words, what flows between them on the edges, parts grouped (`flowchart LR` with subgraphs; `diagrams.md`). A reader who sees only the map knows what the thing is and how it hangs together.
- **The map speaks plainly.** A node says what the part does for someone ("sends the invoice"), its internal name second. Protocols, file names and settings wait in a `View` or the register.
- **State goes on the map, with its reason.** Progress, health or risk is a node's role colour and a few words on it ("blocked: board rev C"). A table of parts, dates or tasks with a status column says that, never why: draw it, or keep it last as reference.
- **The what-ifs are the system's open questions,** asked of the map: "if this part fails", "if we choose B", "if this slips a month". A choice right over the map dims or marks the parts it touches and states the consequence in a number. An open decision is shown this way, then asked on its evidence (`decision.md`).
- **Follow one real thing through.** One request, order or day traced across the map explains more than a paragraph per part: numbered steps beside the map, each sharing a `data-ref` with its node, so reading lights the path. Structure that does not change needs no Back and Next.
- **Dates are a timeline,** with what a slip moves drawn on it.
- **Sections for the parts that matter to this reader,** each opening with its own figure. The others are covered by their line on the map. A `View` holds depth few readers need.
- **The register is reference.** Every task, file or setting sits in one closed list at the end, the page's numbers computed from it (`records.md`).

A map with number tags and one traced request is often the whole page. A view per part suits four parts, not a larger system.
