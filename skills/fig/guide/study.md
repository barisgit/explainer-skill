# When the reader will study, practise or follow steps

A textbook that runs: understanding first, then the reader's own proof that they have it.

- **The figures carry the argument.** The text sets up what to try: a sentence or two, the reader does it, then what they saw gets its name and its formula. Every main idea is something they work with their own hands, on a live model where one can be computed; a still drawing is for what has nothing to try.
- **One subject recurs,** with one thing added each time, so what is new is the only thing to look at. The whole machine appears only once its parts have, in the largest figure. Notation and colours hold from the first figure to the last.
- **Start from the source's figure, made to respond.** The curve the lecture draws, with the parameter it talks about under the reader's hand (`interactive.md`, and `signals.md` for electrical subjects). A page that adds every widget to the slides loses the point.
- **The form follows the idea.** Vary it between sections as a good textbook does:
  - *Guess before telling* when intuition misleads. Show the setup without its outcome and ask for a guess that gives no verdict yet (a `Question` without `answer`, or the page's own control), then let the reader run it: the figure answers, and the explanation follows.
  - *Build up* when the whole is too much at once.
  - *Worked steps* when the method is the point, the numbers carried through to the end.
  - *A live lab* when the reader must feel how one quantity moves another (`interactive.md`).
- **One idea a section:** its figure, the key formula as a display equation, one worked example, one check. Derivations, edge cases and other conventions go in `<details>` folds whose summary is the question they answer ("Why the factor 2?").
- **Worked before asked.** New material needs a worked example before practice; "try first" suits revision. Practice is a `Question` with an `answer` (plausible wrong choices, or a number with a `tolerance`), the explanation inside it, and nothing above it giving the result away.
- **A custom check belongs beside the attempt.** If the reader places a point or draws a curve, put the result there (`fig kit Verdict`). A `btn primary` can pair a check with “Check answer” (`fig kit icons`); keep Reset quiet.
- **Step only where order is the point:** a derivation or an algorithm, in a `Stepper` from `start={1}`, each step showing what changed and what has built up.
- **No click-heavy lexicon.** Twenty terms behind twenty folds teach nothing. Put the terms on the figure they belong to; a term that needs no figure is a row in a table or a `Recall`.
- **Prerequisites open where they are used.** A term from earlier material is a `Term` with its `Recall`, not an aside everyone reads past.
- **Inside a study app,** the app owns the order of lessons, progress and the next button. The lesson brings its figures, worked example and check, and starts at its first idea.
- **Tasks stand out.** A task to solve is an `<aside class="callout">` named in a leading `<b>` ("Task 3"), a common mistake a `caveat` beside its step, steps done in order a `.procedure` list (`fig kit theme`). A formula sheet is a table at the end.
- **Homework and how-tos** follow the source's deliverables in its order and numbering, the first task first with what it depends on, each hard one worked at its own scale or given a way to check the result. Ground the steps in the tools the reader has, asking which. Where the source is wrong, say so beside the step, quoting what it prints.
