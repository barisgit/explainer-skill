# When the reader will study, practise or follow steps

Understanding first, then the reader's own proof that they have it.

- **Start from the source's figure, made to respond.** The curve the lecture draws, with the parameter it talks about under the reader's hand. A page that adds every widget to the slides loses the point.
- **One idea a section:** its figure, the key formula as a display equation, one worked example, one check. Derivations, edge cases and other conventions go in `<details>` folds whose summary is the question they answer ("Why the factor 2?").
- **Worked before asked.** New material needs a worked example before practice; "try first" suits revision. Practice is a `Question` with an `answer` (plausible wrong choices, or a number with a `tolerance`), the explanation inside it, and nothing above it giving the result away.
- **Step only where order is the point:** a derivation or an algorithm, in a `Stepper` from `start={1}`, each step showing what changed and what has built up.
- **Prerequisites open where they are used.** A term from earlier material is a `Term` with its `Recall`, not an aside everyone reads past.
- **Tasks stand out.** A task to solve is an `<aside class="callout">` named in a leading `<b>` ("Task 3"), a common mistake a `caveat` beside its step, steps done in order a `.procedure` list (`kit theme`). A formula sheet is a table at the end.
- **Homework and how-tos** follow the source's deliverables in its order and numbering, the first task first with what it depends on, each hard one worked at its own scale or given a way to check the result. Ground the steps in the tools the reader has, asking which. Where the source is wrong, say so beside the step, quoting what it prints.
