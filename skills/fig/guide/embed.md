# When the fig lives inside an existing app

An embedded fig brings interactive figures, worked examples and checks into a host app (a study app, dashboard or internal tool) instead of replacing the app's chrome.

- **Clear ownership.** The app owns navigation, course order, authentication, mastery tracking and saved state. The fig owns the interactive figures, simulations, worked steps and in-context questions.
- **One trusted MDX lesson, selectable with app text.** Use `pack(path, { inline: true })` or `packSource(mdx, { inline: true, files })` in Bun. Serve the result's `module` as JavaScript. It includes the fragment, scoped CSS, fonts, islands and their runtime. No host Preact, bundler or iframe.

```ts
const { mount } = await import("/lessons/queues.js");
const lesson = mount(container, {
  scheme: "dark", tokens: { "--accent": "#60a5fa" },
  answers: saved, // { [name]: value }; restored silently
  onAnswer: ({ name, value }) => save(name, value),
});
// Query lesson.root. On theme change: lesson.setScheme("light"). Before switching:
lesson.destroy();
```

The host supplies the heading, width and navigation. Use a wide container and constrain the prose, not the figures. Use explicit IDs for lesson links: inline mode omits the sidebar that generates heading IDs. Mount rejects IDs and radio names already in use; keep names added later distinct too. Save answers per lesson and Question name. Questions revealed later also restore silently, using the latest answer. `onAnswer` reports a choice on change, written text on change (usually blur), and a valid number on Check or Enter. To keep drafts, also save raw `input` values, including clears, from `fieldset.written > textarea` and `.numeric-entry > input[data-number-min]` on `lesson.root`. Their IDs encode non-alphanumerics except `-` as `_hex_`. Don’t count drafts as attempts. Restored numbers are graded silently.

Client cleanups must release their resources without throwing. `destroy()` continues with other islands and bindings, then reports the first error. Within one island, a throw can stop Preact before it reaches later siblings.

Use a browser with CSS `@scope`. The lesson counteracts Tailwind 3 and 4 Preflight. Preflight can still reach a bare file input, `progress` or `optgroup`, and other layered host rules and stronger selectors such as `#app p` can still style it. Custom properties inherit. Give lesson fonts, keyframes and registered properties distinct names; these are document-wide. For Records, Views, tabs, scrolly, search, reader notes or reply, use the document mode below. Keep untrusted pages in sandboxed iframes.

- **Drop redundant chrome.** Pack with `fig pack page.mdx -o lesson.html --embed --chrome bare` (or `pack(path, { embed: true, chrome: "bare" })` from `@fig/core`) to omit the masthead, contents rail and reader bar while keeping chapter tabs if the lesson uses them.
- **Mount through `@fig/embed`.** The host renders the packed HTML (or served URL) in an auto-sizing iframe with live theme/token sync and events:

```ts
import { mountFig } from "@fig/embed";

// Pass { html } (or a raw HTML string) with a unique id, or { url: "/lessons/queues.html" }.
const fig = mountFig(container, { html: packedHtml }, {
  id: "lesson-queues", // isolates saved answers when mounting raw HTML (srcdoc)
  scheme: "dark",
  tokens: { "--accent": "#2563eb" },
  onAnswer: (a) => recordAnswer(a), // { name, label, value, touched, correct?, recommended? }
  onReply: (detail) => saveReply(detail),
});
// Later: fig.setScheme("light"); fig.setTokens({ "--accent": "#7c3aed" }); fig.destroy();
```

- **Multiple figs on one host.** Pass a unique `id` when mounting inline `{ html }` (`srcdoc`) — or mount by `{ url }` — so each fig's saved answers stay separate in `localStorage`. Use `sandbox: "allow-scripts"` for untrusted figs.
- **In-memory or zero-iframe options.** Backends holding MDX text in memory can use `packSource(mdx, { embed: true, chrome: "bare", files })` (no caller-managed files; uses a self-cleaning temp dir) and `checkHtml(html)` from `@fig/core`. Preact hosts rendering individual widgets directly without an iframe can wrap `<Plot>`, `<Sim>`, `<Explore>`, `<Stepper>`, `<Question>` or `<Records>` in `<FigScope>` from `@fig/core/live` (with `@fig/core/live.css`).
- **Check at the host's real width.** Inspect the embedded fig inside its actual container width (and on phone) in light and dark, not only full-bleed desktop.
