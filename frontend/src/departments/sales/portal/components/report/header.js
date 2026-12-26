/**
 * TanStack column defs for the header only (the table holds no rows). The server `header` is a tree of
 * `{label, children}` groups and `{fieldname}` leaves; without one, every visible column is a leaf.
 */
export function getColumnDefs(columns, header = []) {
	const byField = Object.fromEntries(columns.map((column) => [column.fieldname, column]))
	const toDef = (node, path) => {
		if (node.fieldname) return byField[node.fieldname] && { id: node.fieldname, header: byField[node.fieldname].label, meta: byField[node.fieldname] }
		const children = node.children.map((child, index) => toDef(child, `${path}.${index}`)).filter(Boolean)
		return children.length ? { id: `group${path}`, header: node.label, columns: children, meta: { label: node.label, description: node.description } } : null
	}
	const tree = header.length ? header : columns.map((column) => ({ fieldname: column.fieldname }))
	return tree.map((node, index) => toDef(node, String(index))).filter(Boolean)
}

/** Header cells with CSS grid placement; TanStack gives a shallow leaf `rowSpan` > 1 and its covered cells 0. */
export function getHeaderCells(headerGroups, leafIds) {
	return headerGroups.flatMap((group, row) =>
		group.headers
			.filter((header) => header.rowSpan > 0)
			.map((header) => {
				const isLeaf = !header.column.columns?.length
				const firstLeaf = isLeaf ? header.column.id : header.column.getLeafColumns()[0].id
				return {
					id: header.id,
					columnId: header.column.id,
					meta: header.column.columnDef.meta,
					isLeaf,
					row: row + 1,
					rowSpan: header.rowSpan,
					column: leafIds.indexOf(firstLeaf) + 1,
					colSpan: header.colSpan,
				}
			}),
	)
}
