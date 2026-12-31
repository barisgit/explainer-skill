# When the reader must choose, approve or answer

The reader should see what each choice does before choosing.

- **One figure, every option.** Put the options on one figure at one scale: side by side for two or three (`.cols`, `fig kit layouts`), bars or lines on one axis for more, a slider when the option is an amount. Show the quantity that settles it: for "how much", the step from one size to the next, not the totals, unless a total must fit a limit; when two numbers decide (cost against latency), both on the marks.
- **Tried beats described.** When an option can be tried, try it and show what came out: the real output, the measured number, the variants themselves at readable size. Otherwise model it, and say so in one line beside the figure.
- **Ask on the evidence.** The `Question` sits under the figure it rests on. When the options are a comparison's rows, the rows are the choices (`rows`, `cols`). Mark yours with `recommended`, add `note` where the reader may want to say why, and offer "both", "test first" or "need more context" when those are real outcomes; `multiple` when several may be chosen.
- **Only what moves the choice.** Leave out what is the same under every option, unless it could make the reader refuse them all. What the source does not say about an option is unknown, not no.
- **Many items to judge** (a review, an approval list): show only the items that need this reader, each whole where it is answered: what happens now and what would happen instead as two numbers or a small figure, the question beside it, nothing behind a click. `Records` with `open` and `reply` answers single-choice items in their rows. When the source says too little to judge an item, ask whoever wanted the page.
- **End on the choice.** For example, a bar per fix, then the question whose rows are the fixes.

## The review loop

A decision page is a conversation: `fig serve` brings the reader's answers and margin notes back to you.

1. `fig serve page.html --wait` prints the reader's URL, then their reply as Markdown, and stops. Give them the URL. Without `--wait` it keeps serving and prints each reply as it arrives.
2. Act on every answer and note. A note on a part is about that part: change the figure there, not just the text around it. An answer marked `(default)` was never touched, so it is not a decision.
3. Pack over the same file and serve it at the same address: it becomes the next version, and answers not yet sent are kept. Show what changed because of the reply, and ask only what is still open.

`--host` lets a reader on another machine in; the reply API is anonymous, so only on a trusted network. A page opened as a file has Copy in its reply dialog instead: the reader pastes the reply to you. Leave notes on: they often say what no question asked.
