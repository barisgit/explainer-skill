# When the page has a chart

A chart reads when its point lands before any text around it.

- **Form follows the claim.** A gap is bars on one scale, a trend a line, a surplus that disappears a line over stacked columns. One value is a number (`.stats`), not a one-bar chart.
- **`Plot` first.** For a few bars, lines or stems it puts names and values on the marks for you; `Chart` is for what it cannot draw (zoom, heatmaps, sankey, many series).
- **Names and values sit on the marks.** A legend, axis title or gridline stays only when it says what the marks do not. One precision in text, marks and table: the one the reader needs.
- **The accent means one thing on the whole page: the finding.** The rest stays muted ink. A limit or target is a marked line carrying its name.
- **The chart says what its parts mean:** a note, span or arrow on the region or point (`fig kit Plot`), and the word in the text coloured as its series (`data-tone`), so the text is the legend.
- **Compared states stand side by side at one scale** (`.cols`, `fig kit layouts`): what the reader must compare shows without a click; a switch is for the states beyond those. A what-if moves the chart itself (`fig kit Explore`), its key number on the marks rather than in a sentence beside them.
