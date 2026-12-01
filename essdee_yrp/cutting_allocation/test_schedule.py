from unittest import TestCase

from frappe.utils import getdate

from essdee_yrp.cutting_allocation.schedule import CuttingRow, schedule_cutting_rows
from essdee_yrp.finishing_allocation.test_schedule import calendar

# INDEX 1 "HOLIDAYS" of the Winter 2026 delivery plan.
SHEET_HOLIDAYS = ("2026-08-02", "2026-08-15", *[f"2026-11-{day:02d}" for day in range(7, 16)])


def row(qty, target):
	return CuttingRow(qty, target)


def dates(results):
	return [(str(result.start_date), str(result.end_date), str(result.dispatch_date)) for result in results]


class TestScheduleCuttingRows(TestCase):
	"""The Winter machine / Winter Manual sheets' Z, AA, AB and AC formulas."""

	def schedule(self, *rows, start="2026-12-01"):
		return schedule_cutting_rows(list(rows), getdate(start) if start else None, calendar(*SHEET_HOLIDAYS))

	def test_duration_is_qty_over_target(self):
		self.assertEqual(self.schedule(row(33000, 5000), start="2026-06-25")[0].duration, 6.6)

	def test_end_and_dispatch_follow_workday_intl(self):
		# Winter machine row 3: C0226-18.
		self.assertEqual(
			dates(self.schedule(row(33000, 5000), start="2026-06-25")),
			[("2026-06-25", "2026-07-02", "2026-07-03")],
		)

	def test_chained_start_is_next_working_day_after_previous_end_even_for_short_rows(self):
		# Winter machine rows 8-12: a row under one day still pushes the next start a working day.
		results = self.schedule(
			row(7253, 4000),
			row(1750, 4000),
			row(15000, 4000),
			row(4500, 6000),
			row(5000, 8000),
			start="2026-07-20",
		)
		self.assertEqual(
			[(start, end) for start, end, _dispatch in dates(results)],
			[
				("2026-07-20", "2026-07-21"),
				("2026-07-22", "2026-07-22"),
				("2026-07-23", "2026-07-27"),
				("2026-07-28", "2026-07-28"),
				("2026-07-29", "2026-07-29"),
			],
		)

	def test_only_the_queue_start_is_typed_every_later_row_chains(self):
		results = self.schedule(row(5000, 12000), row(400, 4000), row(1900, 7000), start="2026-08-14")
		self.assertEqual(
			dates(results),
			[
				("2026-08-14", "2026-08-14", "2026-08-17"),
				("2026-08-17", "2026-08-17", "2026-08-18"),
				("2026-08-18", "2026-08-18", "2026-08-19"),
			],
		)

	def test_sheet_holidays_are_skipped(self):
		# Winter Manual row 70: F0826-34 crosses the 07-11 to 15-11 holidays.
		self.assertEqual(
			dates(self.schedule(row(11250, 6000), start="2026-11-06")),
			[("2026-11-06", "2026-11-16", "2026-11-17")],
		)

	def test_row_without_target_gets_no_dates_and_does_not_break_the_chain(self):
		results = self.schedule(row(4000, 4000), row(5000, 0), row(4000, 4000))
		self.assertIsNone(results[1].duration)
		self.assertIsNone(results[1].end_date)
		self.assertEqual(str(results[2].start_date), "2026-12-03")

	def test_queue_without_a_start_is_unscheduled(self):
		results = self.schedule(row(4000, 4000), row(4000, 4000), start=None)
		self.assertEqual(dates(results), [("None", "None", "None"), ("None", "None", "None")])
