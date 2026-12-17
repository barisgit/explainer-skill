/* The question each example answers, read from its own prompt.md so the gallery never carries a copy. */
import battery from "./battery/prompt.md" with { type: "text" };
import btree from "./btree-index/prompt.md" with { type: "text" };
import dijkstra from "./dijkstra/prompt.md" with { type: "text" };
import echarts from "./echarts-compressed/prompt.md" with { type: "text" };
import electricity from "./electricity-mix/prompt.md" with { type: "text" };
import fourier from "./fourier-series/prompt.md" with { type: "text" };
import i2c from "./i2c-pull-ups/prompt.md" with { type: "text" };
import litestream from "./litestream-tour/prompt.md" with { type: "text" };
import prices from "./negative-prices/prompt.md" with { type: "text" };
import modules from "./node-modules/prompt.md" with { type: "text" };
import database from "./saas-database/prompt.md" with { type: "text" };
import line from "./transmission-line/prompt.md" with { type: "text" };

export const prompts = {
	battery,
	"btree-index": btree,
	dijkstra,
	"echarts-compressed": echarts,
	"electricity-mix": electricity,
	"fourier-series": fourier,
	"i2c-pull-ups": i2c,
	"litestream-tour": litestream,
	"negative-prices": prices,
	"node-modules": modules,
	"saas-database": database,
	"transmission-line": line,
};
