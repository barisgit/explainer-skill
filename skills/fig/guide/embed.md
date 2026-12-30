# When the fig lives inside an existing app

An embedded fig brings interactive figures, worked examples and checks into a host app (a study app, dashboard or internal tool) instead of replacing the app's chrome.

- **Clear ownership.** The app owns navigation, course order, authentication, mastery tracking and saved state. The fig owns the interactive figures, simulations, worked steps and in-context questions.
- **Drop redundant chrome.** Omit a page masthead, contents rail, navigation tabs or "next lesson" buttons the host app already renders. Start directly at the first idea or figure.
- **Same MDX, embed output.** Author the same `page.mdx` and pack or render it for the host via `@fig/embed` and `@fig/core` (follow the app's existing integration). Wire theme tokens and `onAnswer` / `onReply` callbacks to the host rather than local-only state.
- **Check at the host's real width.** Inspect the embedded fig inside its actual container width (and on phone) in light and dark, not only full-bleed desktop.
