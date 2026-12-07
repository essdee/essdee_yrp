from essdee_yrp.cutting_allocation.allocation import (
	CUTTING_TYPES,
	resequence_priorities,
	schedule_cutting_type,
)


def execute():
	"""Renumber the open T&As of each cutting queue 1..n and move the queue start to the first open one."""
	for cutting_type in CUTTING_TYPES:
		resequence_priorities(cutting_type)
		schedule_cutting_type(cutting_type)
