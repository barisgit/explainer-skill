import { SETTLED } from "./support.ts";

/** Every text the kit scripts and components add, by kitLabels key, as an English page shows it. */
export const ENGLISH = {
	theme: "Theme",
	themeSystem: "System",
	themeLight: "Light",
	themeDark: "Dark",
	codeWrap: "Wrap",
	codeCopy: "Copy",
	codeCopied: "Copied",
	codeSelected: "Selected",
	codeFailed: "Copy failed",
	expandFigure: "Expand figure",
	viewerFigure: "Figure",
	zoomIn: "Zoom in",
	zoomOut: "Zoom out",
	fitFigure: "Fit",
	back: "Back",
	play: "Play",
	pause: "Pause",
	next: "Next",
	stepControls: "Step controls",
	step: "Step",
	stepper: "Step-through; use the arrow keys",
	reset: "Reset",
	rotate: "Rotate view",
	time: "Time",
	frame: "Step forward",
	presets: "Presets",
	trace: "Over time",
	speed: "Speed",
	contents: "Contents",
	breadcrumb: "Breadcrumb",
	expandAll: "Expand all",
	collapseAll: "Collapse all",
	overview: "Overview",
	search: "Search",
	searchNone: "No matches",
	searchCount: "Results: {total}",
	searchSome: "First {shown} of {total}",
	reply: "Reply",
	notes: "Notes",
	notesHint: "Select a passage or click a diagram part to add a note.",
	clear: "Clear answers and notes",
	clearConfirm: "Clear everything?",
	clearPrompt: "Press again to clear all answers and notes.",
	clearCancelled: "Clear cancelled.",
	clearAnswers: "Clear answers",
	clearAnswersPrompt: "Press again to clear all answers.",
	yourReply: "Your reply",
	close: "Close",
	copyReply: "Copy reply",
	copied: "Copied. Paste it to the agent.",
	copyFailed: "Copy failed: select the text above and copy it.",
	remove: "Remove",
	note: "Note",
	notePlaceholder: "Note",
	addNote: "Add note",
	noteOn: "Note on",
	part: "Part",
	cancel: "Cancel",
	saveNote: "Save note",
	deleteNote: "Delete",
	done: "Done",
	noteSaved: "Note saved.",
	toReply: "Go to Reply",
	figure: "figure",
	page: "page",
	answered: "{answered} of {total} answered",
	sendReply: "Send reply",
	sending: "Sending…",
	sent: "Sent.",
	sentChanged: "Sent as it was when you pressed Send; send again to include your changes since.",
	sendFailed: "Send failed: {reason}. Your answers and notes are kept.",
	unconfirmed: "Could not confirm delivery: {reason}. Send again: it is stored once.",
	unreachable: "the server did not answer",
	noReceipt: "no receipt from the server",
	readerName: "Your name (optional)",
	showAnswer: "Show answer",
	recommended: "Recommended",
	targetMet: "Target met",
	atRisk: "At risk",
	neither: "Neither",
	right: "Right",
	wrong: "Wrong",
	checkAnswer: "Check answer",
	enterNumber: "Enter a number.",
	off: "off",
	recordsTree: "Tree",
	recordsTable: "Table",
	recordsBoard: "Board",
	recordsView: "View",
	recordsSearch: "Search",
	recordsAnswer: "Answer",
	recordsNote: "Note",
	recordsTotal: "Total",
	recordsShown: "{shown} of {total}",
	recordsCount: "Records",
	recordsNoMatches: "No matches",
	recordsClear: "Clear filters",
	recordsKnown: "{value} known, {missing} without a value",
	recordsUnknown: "unknown, {missing} without a value",
};

export const SLOVENIAN: typeof ENGLISH = {
	theme: "Tema",
	themeSystem: "Sistemska",
	themeLight: "Svetla",
	themeDark: "Temna",
	codeWrap: "Prelomi",
	codeCopy: "Kopiraj",
	codeCopied: "Kopirano",
	codeSelected: "Izbrano",
	codeFailed: "Kopiranje ni uspelo",
	expandFigure: "Povečaj sliko",
	viewerFigure: "Slika",
	zoomIn: "Približaj",
	zoomOut: "Oddalji",
	fitFigure: "Prilagodi",
	back: "Nazaj",
	play: "Predvajaj",
	pause: "Premor",
	next: "Naprej",
	stepControls: "Upravljanje korakov",
	step: "Korak",
	stepper: "Po korakih; uporabite puščici",
	reset: "Ponastavi",
	rotate: "Zavrti pogled",
	time: "Čas",
	frame: "Korak naprej",
	presets: "Prednastavitve",
	trace: "Skozi čas",
	speed: "Hitrost",
	contents: "Vsebina",
	breadcrumb: "Drobtine",
	expandAll: "Razširi vse",
	collapseAll: "Strni vse",
	overview: "Pregled",
	search: "Išči",
	searchNone: "Ni zadetkov",
	searchCount: "Zadetki: {total}",
	searchSome: "Prvih {shown} od {total}",
	reply: "Odgovor",
	notes: "Opombe",
	notesHint: "Za opombo izberite besedilo ali kliknite del diagrama.",
	clear: "Počisti odgovore in opombe",
	clearConfirm: "Počistim vse?",
	clearPrompt: "Pritisnite še enkrat, da počistite vse.",
	clearCancelled: "Čiščenje preklicano.",
	clearAnswers: "Počisti odgovore",
	clearAnswersPrompt: "Pritisnite še enkrat, da počistite vse odgovore.",
	yourReply: "Vaš odgovor",
	close: "Zapri",
	copyReply: "Kopiraj odgovor",
	copied: "Kopirano. Prilepite agentu.",
	copyFailed: "Kopiranje ni uspelo: označite besedilo zgoraj.",
	remove: "Odstrani",
	note: "Opomba",
	notePlaceholder: "Opomba za agenta",
	addNote: "Dodaj opombo",
	noteOn: "Opomba k",
	part: "Del",
	cancel: "Prekliči",
	saveNote: "Shrani opombo",
	deleteNote: "Izbriši",
	done: "Končano",
	noteSaved: "Opomba je shranjena.",
	toReply: "Pojdi na Odgovor",
	figure: "slika",
	page: "stran",
	answered: "{answered} od {total} odgovorjenih",
	sendReply: "Pošlji odgovor",
	sending: "Pošiljam …",
	sent: "Poslano.",
	sentChanged: "Poslano, kot je bilo ob pritisku na Pošlji; za poznejše spremembe pošljite znova.",
	sendFailed: "Pošiljanje ni uspelo: {reason}. Odgovori in opombe so ohranjeni.",
	unconfirmed: "Dostave ni bilo mogoče potrditi: {reason}. Pošljite znova: shrani se enkrat.",
	unreachable: "strežnik se ni odzval",
	noReceipt: "strežnik ni potrdil prejema",
	readerName: "Vaše ime (neobvezno)",
	showAnswer: "Pokaži odgovor",
	recommended: "Priporočeno",
	targetMet: "Cilj dosežen",
	atRisk: "Ogroženo",
	neither: "Nobeno",
	right: "Pravilno",
	wrong: "Napačno",
	checkAnswer: "Preveri odgovor",
	enterNumber: "Vpiši število.",
	off: "izklopljeno",
	recordsTree: "Drevo",
	recordsTable: "Tabela",
	recordsBoard: "Tabla",
	recordsView: "Pogled",
	recordsSearch: "Iskanje",
	recordsAnswer: "Odgovor",
	recordsNote: "Opomba",
	recordsTotal: "Skupaj",
	recordsShown: "{shown} od {total}",
	recordsCount: "Zapisi",
	recordsNoMatches: "Ni zadetkov",
	recordsClear: "Počisti filtre",
	recordsKnown: "znanih {value}, {missing} brez vrednosti",
	recordsUnknown: "neznano, {missing} brez vrednosti",
};

/**
 * Page script that works each kit component with a label and resolves `contract` with the name of every text that is not
 * `expected`'s (see packAndRun). The page needs a stepper (#s), nested views p and i with no .back link (the overview's name is
 * the label), a section with two folds first, a radio question with a "b" option, and three note parts: data-ref "cache" in a
 * section headed Items, "db" in a figure named Scheme, and "loose" outside any section. Records with two tasks, three views and
 * a search are worked when the page has them (an .mdx page; an HTML page cannot write the component).
 */
export const labelsScript = (expected: typeof ENGLISH) => `const L = ${JSON.stringify(expected)};
const $ = (selector, root = document) => root.querySelector(selector);
const aria = (selector, root) => $(selector, root)?.getAttribute("aria-label");
const failures = [];
const expect = (name, ok) => ok || failures.push(name);
// Resolves once the router has shown the new hash: its hashchange listener was added first, so it has run.
const navigate = (hash) => new Promise((shown) => { addEventListener("hashchange", shown, { once: true }); location.hash = hash; });
const changed = (node) => new Promise((done) => new MutationObserver((_, seen) => { seen.disconnect(); done(); }).observe(node, { childList: true, subtree: true, characterData: true }));

function steps() {
	const play = $("[data-play]");
	expect("stepper buttons", $("[data-go='-1']").textContent === L.back && play.textContent === L.play && $("[data-go='1']").textContent === L.next);
	expect("stepper accessible names", aria(".player") === L.stepControls && aria(".player input") === L.step && aria("#s") === L.stepper);
	play.click();
	expect("stepper pause", play.textContent === L.pause);
	play.click();
}

async function views() {
	const all = $(".fold-all");
	expect("expand all", all.textContent === L.expandAll);
	all.click();
	expect("collapse all", all.textContent === L.collapseAll);
	expect("contents rail", $(".toc-toggle").textContent === L.contents && aria(".toc") === L.contents && $("#toc-list > li > a").textContent === L.overview);
	await navigate("#p/a");
	expect("trail", aria(".view.active .trail") === L.breadcrumb && $(".view.active .crumbs a").textContent === L.overview);
	await navigate("");
}

async function records() {
	const block = $("[data-records]");
	if (!block) {
		return;
	}
	const views = [...block.querySelectorAll(".toolbar .seg span")].map((s) => s.textContent).join("|");
	expect("records views", views === [L.recordsTree, L.recordsTable, L.recordsBoard].join("|") && aria(".toolbar .seg", block) === L.recordsView);
	const search = $("input[type=search]", block);
	expect("records search", search.getAttribute("aria-label") === L.recordsSearch && search.placeholder === L.recordsSearch);
	expect("records count", $("output", block).textContent === L.recordsShown.replace("{shown}", "2").replace("{total}", "2"));
	expect("records total and expand all", $(".total", block).firstElementChild.textContent === L.recordsTotal && $(".fold-all", block).textContent === L.expandAll);
	const note = $("textarea[data-note]", block);
	expect("records note", note.placeholder === L.recordsNote && note.getAttribute("aria-label").startsWith(L.recordsNote));
	const tabled = changed(block);
	$(".toolbar .seg label:nth-child(2) input", block).click();
	await tabled;
	expect("records answer column", $("thead th:last-child", block).textContent === L.recordsAnswer);
	const treed = changed(block);
	$(".toolbar .seg label:nth-child(1) input", block).click();
	await treed;
	const drawn = changed(block);
	search.value = "zzz";
	search.dispatchEvent(new Event("input", { bubbles: true }));
	await drawn;
	expect("records no matches", $("output", block).textContent === L.recordsNoMatches && $(".reset", block).textContent === L.recordsClear);
	const cleared = changed(block);
	$(".reset", block).click();
	await cleared;
}

function clearing() {
	const reply = $(".reply-bar .primary");
	const clear = $(".reply-bar .btn:not(.primary)");
	expect("reply button", reply.textContent === L.reply);
	$("[data-reply] input[value=b]").click();
	expect("reply count and clear", reply.textContent === L.reply + " (1)" && clear.textContent === L.clear);
	expect("answered count", $(".reply-progress").textContent === L.answered.replace("{answered}", "1").replace("{total}", String(document.querySelectorAll("fieldset[data-reply]").length)));
	clear.click();
	expect("clear asks", clear.textContent === L.clearConfirm && $(".reply-bar [role=status]").textContent === L.clearPrompt);
	document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
	expect("clear cancelled", clear.textContent === L.clear && $(".reply-bar [role=status]").textContent === L.clearCancelled);
}

async function note() {
	$("[data-ref=cache]").click();
	expect("note hint", $(".reply-hint").textContent === L.noteOn + " \u201ccache\u201d");
	$(".reply-hint").click();
	const pop = $(".reply-pop");
	const text = $("textarea", pop);
	expect("note editor", pop.getAttribute("aria-label") === L.addNote && text.getAttribute("aria-label") === L.note && text.placeholder === L.notePlaceholder && $(".meta", pop).textContent === L.part + ": cache");
	expect("note editor buttons", $(".btn:not(.primary)", pop).textContent === L.cancel && $(".primary", pop).textContent === L.saveNote);
	text.value = "x";
	text.dispatchEvent(new Event("input"));
	$(".primary", pop).click();
	expect("note saved", $(".reply-pop .meta").textContent === L.noteSaved && $(".reply-pop .btn").textContent === L.toReply && $(".reply-bar [role=status]").textContent === L.noteSaved);
	$(".reply-pop .btn").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
	await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
	$(".reply-mark").click();
	const saved = $(".reply-note-pop");
	expect("saved note popover", saved.getAttribute("aria-label") === L.noteOn + " \u201ccache\u201d" && $(".reply-delete", saved).textContent === L.deleteNote && $(".primary", saved).textContent === L.done);
	$(".primary", saved).click();
	for (const ref of ["db", "loose"]) {
		$("[data-ref=" + ref + "]").click();
		$(".reply-hint").click();
		$(".reply-pop textarea").value = "x";
		$(".reply-pop textarea").dispatchEvent(new Event("input"));
		$(".reply-pop .primary").click();
	}
}

async function dialog() {
	// A note whose part is gone has no mark to be edited at, so the dialog keeps its field and Remove.
	$("[data-ref=loose]").removeAttribute("data-ref");
	$(".reply-bar .primary").click();
	const box = $(".reply-dialog");
	expect("dialog", aria(".reply-dialog") === L.yourReply && $("h2", box).textContent === L.yourReply && $("header .btn", box).textContent === L.close);
	const captions = [...box.querySelectorAll(".reply-note .meta")].map((p) => p.textContent);
	expect("note captions", captions.join("|") === ["cache · § Items", "db · " + L.figure + " \u201cScheme\u201d", "loose · " + L.page].join("|"));
	const markdown = $(".reply-md", box).textContent;
	expect("the reply Markdown locates notes in English", markdown.includes('(figure "Scheme")') && markdown.includes("(page)"));
	expect("dialog notes", box.querySelectorAll(".reply-note textarea").length === 1 && aria(".reply-note textarea", box) === L.note && $(".reply-note .btn", box).textContent === L.remove && $("footer .primary", box).textContent === L.copyReply);
	const status = changed($("footer [role=status]", box));
	$("footer .primary", box).click();
	await status;
	expect("copy status", [L.copied, L.copyFailed].includes($("footer [role=status]", box).textContent));
	box.close();
}

${SETTLED}
var contract = settled.then(async () => {
	steps();
	await views();
	await records();
	clearing();
	await note();
	await dialog();
	return failures;
});
`;
