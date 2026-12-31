import { formatDate, todayIso } from "../../components/reports/reportUtils.js"
import { workEntryReportColumns } from "./workEntryReportState.js"
import { formatCurrency, toNumber } from "./workEntryUtils.js"

const PRINT_BRAND_TITLE = "Essdee Work Entry"

function escapeHtml(value) {
	return String(value ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;")
}

function buildSummaryStripHtml(scope, metrics = {}) {
	if (scope === "finishing") {
		return `<div class="we-p-summary">
	<div class="we-p-card">
		<span class="we-p-card__label">Salary Amount</span>
		<strong class="we-p-card__val">${escapeHtml(formatCurrency(toNumber(metrics.salaryAmount)))}</strong>
	</div>
	<div class="we-p-card">
		<span class="we-p-card__label">Total Advance</span>
		<strong class="we-p-card__val">${escapeHtml(formatCurrency(toNumber(metrics.totalAdvance)))}</strong>
	</div>
	<div class="we-p-card we-p-card--accent">
		<span class="we-p-card__label">Total Salary</span>
		<strong class="we-p-card__val we-p-card__val--total">${escapeHtml(formatCurrency(toNumber(metrics.totalSalary)))}</strong>
	</div>
</div>`
	}
	return `<div class="we-p-summary we-p-summary--cut">
	<div class="we-p-card">
		<span class="we-p-card__label">Total Qty</span>
		<strong class="we-p-card__val">${escapeHtml(metrics.qtyByUom || "0")}</strong>
	</div>
	<div class="we-p-card we-p-card--accent">
		<span class="we-p-card__label">Total Salary</span>
		<strong class="we-p-card__val we-p-card__val--total">${escapeHtml(formatCurrency(toNumber(metrics.totalSalary)))}</strong>
	</div>
</div>`
}

function buildSectionTableHtml(section, scope, columns) {
	const isFinishing = scope === "finishing"
	const rows = Array.isArray(section?.rows) ? section.rows : []

	const headerHtml = columns
		.map((col) => (col.align === "right" ? `<th class="we-p-num">${escapeHtml(col.label)}</th>` : `<th>${escapeHtml(col.label)}</th>`))
		.join("")

	const bodyHtml = rows.length
		? rows
			.map((row) => {
				if (isFinishing) {
					const advText = toNumber(row?.advance) ? formatCurrency(row.advance) : "₹0.00"
					return `<tr>
	<td class="we-p-id">${escapeHtml(row?.employee || "—")}</td>
	<td>${escapeHtml(row?.employee_name || row?.employee || "—")}</td>
	<td>${escapeHtml(row?.operation || "—")}</td>
	<td class="we-p-num we-p-amt">${escapeHtml(advText)}</td>
	<td class="we-p-num we-p-amt">${escapeHtml(formatCurrency(toNumber(row?.salary_amount)))}</td>
	<td class="we-p-num we-p-amt we-p-amt--total">${escapeHtml(formatCurrency(toNumber(row?.total_value)))}</td>
</tr>`
				}
				return `<tr>
	<td class="we-p-id">${escapeHtml(row?.employee || "—")}</td>
	<td>${escapeHtml(row?.employee_name || row?.employee || "—")}</td>
	<td>${escapeHtml(row?.operation || "—")}</td>
	<td class="we-p-num we-p-amt">${escapeHtml(row?.qty_by_uom || "0")}</td>
	<td class="we-p-num we-p-amt we-p-amt--total">${escapeHtml(formatCurrency(toNumber(row?.total_value)))}</td>
</tr>`
			})
			.join("")
		: `<tr><td colspan="${columns.length}" class="we-p-empty">No rows</td></tr>`

	const headingHtml = section?.heading
		? `<div class="we-p-section-head">${escapeHtml(section.heading)}</div>`
		: ""

	return `<section class="we-p-section">
	${headingHtml}
	<table class="we-p-table">
		<thead><tr>${headerHtml}</tr></thead>
		<tbody>${bodyHtml}</tbody>
	</table>
</section>`
}

/**
 * Shared print formatter for both Cutting and Finishing (Ironing) Work Entry Reports.
 * Adapts columns and summary totals automatically based on `scope` ("finishing" | "cutting").
 */
export function buildWorkEntryReportPrintHtml({
	scope = "cutting",
	title = "",
	subtitle = "",
	sections = [],
	metrics = {},
	printedOn = "",
} = {}) {
	const normalizedScope = scope === "finishing" ? "finishing" : "cutting"
	const columns = workEntryReportColumns(normalizedScope)
	const reportLabel =
		String(title || "").trim()
		|| (normalizedScope === "finishing" ? "Finishing Work Entry Report" : "Cutting Work Entry Report")
	const printDate = printedOn || formatDate(todayIso())
	const sectionHtml = (Array.isArray(sections) ? sections : [])
		.map((section) => buildSectionTableHtml(section, normalizedScope, columns))
		.join("")

	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(`${PRINT_BRAND_TITLE} — ${reportLabel}`)}</title>
<style>
	@page {
		size: A4 portrait;
		margin: 10mm;
		@top-left { content: ""; }
		@top-center { content: ""; }
		@top-right { content: ""; }
		@bottom-left { content: ""; }
		@bottom-center { content: ""; }
		@bottom-right { content: ""; }
	}
	* { box-sizing: border-box; }
	html, body {
		margin: 0;
		padding: 0;
		background: #ffffff;
		color: #000000;
		font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
		font-size: 12.5px;
		line-height: 1.35;
		-webkit-print-color-adjust: exact;
		print-color-adjust: exact;
	}
	.we-p-doc { width: 100%; }
	.we-p-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: 12px;
		padding-bottom: 8px;
		margin-bottom: 12px;
		border-bottom: 2px solid #000000;
	}
	.we-p-brand {
		margin: 0;
		font-size: 19px;
		font-weight: 800;
		letter-spacing: -0.01em;
		color: #000000;
	}
	.we-p-report-name {
		margin: 2px 0 0;
		font-size: 13px;
		font-weight: 600;
		color: #222222;
	}
	.we-p-meta {
		text-align: right;
		font-size: 11.5px;
		color: #333333;
	}
	.we-p-meta div + div { margin-top: 2px; }
	.we-p-summary {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		margin-bottom: 12px;
	}
	.we-p-summary--cut {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.we-p-card {
		border: 1px solid #333333;
		border-radius: 4px;
		padding: 7px 10px;
		background: #fafafa;
		break-inside: avoid;
	}
	.we-p-card--accent {
		border: 1.5px solid #000000;
		background: #f2f2f2;
	}
	.we-p-card__label {
		display: block;
		font-size: 10.5px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: #333333;
	}
	.we-p-card__val {
		display: block;
		margin-top: 2px;
		font-size: 16px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: #000000;
	}
	.we-p-card__val--total {
		font-size: 17px;
	}
	.we-p-section { margin-bottom: 14px; }
	.we-p-section-head {
		padding: 5px 8px;
		margin-bottom: 6px;
		background: #efefef;
		border-left: 3px solid #000000;
		font-size: 12.5px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		page-break-after: avoid;
	}
	.we-p-table {
		width: 100%;
		border-collapse: collapse;
	}
	.we-p-table thead { display: table-header-group; }
	.we-p-table tr { break-inside: avoid; }
	.we-p-table th,
	.we-p-table td {
		border: 1px solid #444444;
		padding: 6px 8px;
		text-align: left;
		vertical-align: middle;
	}
	.we-p-table th {
		background: #f0f0f0;
		font-size: 11px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.03em;
		color: #000000;
	}
	.we-p-id {
		font-weight: 700;
		white-space: nowrap;
	}
	.we-p-num {
		text-align: right !important;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.we-p-amt {
		font-size: 14.5px;
		font-weight: 700;
		color: #000000;
	}
	.we-p-amt--total {
		font-size: 15.5px;
		font-weight: 800;
	}
	.we-p-empty {
		text-align: center !important;
		color: #555555;
		padding: 14px;
	}
</style>
</head>
<body>
<div class="we-p-doc">
	<header class="we-p-header">
		<div>
			<h1 class="we-p-brand">${escapeHtml(PRINT_BRAND_TITLE)}</h1>
			<p class="we-p-report-name">${escapeHtml(reportLabel)}</p>
		</div>
		<div class="we-p-meta">
			${subtitle ? `<div>${escapeHtml(subtitle)}</div>` : ""}
			<div>Printed: ${escapeHtml(printDate)}</div>
		</div>
	</header>
	${buildSummaryStripHtml(normalizedScope, metrics)}
	${sectionHtml}
</div>
</body>
</html>`
}

export function printWorkEntryReport(options = {}) {
	if (typeof document === "undefined") return null
	const html = buildWorkEntryReportPrintHtml(options)
	for (const previous of document.querySelectorAll("iframe[data-work-entry-report-print]")) {
		previous.remove()
	}
	const frame = document.createElement("iframe")
	frame.setAttribute("aria-hidden", "true")
	frame.dataset.workEntryReportPrint = ""
	frame.style.cssText = "position: fixed; right: 0; bottom: 0; width: 0; height: 0; border: 0;"
	document.body.appendChild(frame)
	const frameDocument = frame.contentDocument
	frameDocument.open()
	frameDocument.write(html)
	frameDocument.close()
	frame.contentWindow.addEventListener("afterprint", () => frame.remove(), { once: true })
	frame.contentWindow.focus()
	frame.contentWindow.print()
	return frame
}
