# When the reader changes something, or something moves

A playground is the subject itself, already doing the thing, with one part the reader will want to grab. It opens the page when handling it is the explanation; in a build-up it grows a part at a time, after a puzzle it settles the guess, and in running text it can be small. The main picture is usually yours to make. If swapping the labels would make it fit another subject, draw the subject instead.

| The reader asks | Give them |
|---|---|
| "What if this were bigger?" | The thing itself to drag, the numbers moving with it |
| "What if we did it the other way?" | One drawing that rearranges into the other |
| "How does it get from here to there?" | The change played once, then scrubbed or stepped |
| "What happens in a real case?" | A worked example with real values, then its input made editable |
| "Where does it break?" | A range that passes the edge, and a preset that lands on it |

**The reader's hand**

- **The main figure changes what the page is about.** The reader alters the cause the title names and watches its effect follow. Switching between finished pictures, or a slider on a number in between, leaves that link to be taken on trust. When computing it in full is too much, a simple model or published measurements between known cases will do, named as such.
- **Drag the thing, not a slider about it.** The load, the pole, the bob, the end of the outage: a knob on the part that changes, and the sentence before the figure says what to grab. A slider suits what has no place in the picture. Every drag also works from the keyboard, as `fig kit Sim` knobs do.
- **One state, several views.** Dragging in one moves the others in the same frame: the thing, its curve, the number that decides. That link is often the explanation.
- **Two to four controls a figure.** Presets named for what they show. The next figure reuses this one with one thing added.
- **Each section earns its own.** Ask of every claim whether the reader could try it instead of reading it. Keep still what has nothing to try: a slider over a sentence's worth of truth is decoration.

**Motion**

- **Move what changes.** The same parts travel, split, fill or queue. Fade only what stops applying.
- **Let it carry meaning.** Speed is speed, a pile is a backlog. Leave out motion that says nothing.
- **Follow the reader.** A change starts with their action, can be reversed halfway and settles within about a second. A process runs with Play, sped up or scrubbed so the end is seconds away. When its course over time is the answer, plot the course.
- **The still frame tells the story.** It is what loads, prints and shows under reduced motion (a Sim's `still`), with the key number where it is measured.
- **Keep it sharp.** Redraw the shape each frame, on a canvas or as SVG attributes from `requestAnimationFrame`. CSS `transform` or `opacity` on parts inside an SVG can turn blocky while it runs.
- **Look at the middle.** Halfway, lines still join, nothing overlaps, text is readable. `fig check page.html --do film:#lab --do click:#after` saves the frames.

Something that runs or is dragged is a `Sim` (`fig kit Sim`); an `at` Sim with a `duration` loops and gets a Time slider, or put a time knob on the drawing's own time axis. `fig kit scene` is for 3D, when depth shows what a flat view hides, often as line art. A picture that rearranges is a `.tsx` of your own whose first line is `"use client"` (`fig kit page`), with controls from `fig kit leaves` and the kit's colour tokens.
