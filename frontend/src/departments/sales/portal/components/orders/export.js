import { parseDateValue } from "@/components/list/format"

/** Fusion exports order-sheet numbers and date text, independently of the screen columns. */
export function orderExportColumns(columns, internal) {
	return columns.filter((column) => column.fieldname !== "commitment_level_label" || internal).map((column) => {
		if (column.type === "index") return column
		const fieldname = column.fieldname === "name" ? "order_sheet_no" : column.fieldname
		return {
			...column,
			fieldname,
			label: column.fieldname === "name" ? "Order Sheet No" : column.label,
			type: "data",
			format: (value) => {
				if (value === null || value === undefined) return "---"
				if (!["date", "datetime"].includes(column.type)) return String(value)
				const date = parseDateValue(value)
				if (Number.isNaN(date.getTime())) return String(value)
				const pad = (number) => String(number).padStart(2, "0")
				const day = `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`
				return String(value).includes(":") ? `${day} (${pad(date.getHours())}:${pad(date.getMinutes())})` : day
			},
		}
	})
}
