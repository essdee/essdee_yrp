"""Cutting Allocation date engine: the "Winter machine" / "Winter Manual" sheets' WORKDAY.INTL formulas."""

from dataclasses import dataclass
from datetime import date

from essdee_yrp.finishing_allocation.schedule import add_working_days
from essdee_yrp.time_and_action.holidays import HolidayCalendar


@dataclass(frozen=True)
class CuttingRow:
	"""One T&A in a cutting unit's priority order: pieces and pieces per day."""

	qty: float
	target: float


@dataclass(frozen=True)
class CuttingSchedule:
	duration: float | None
	start_date: date | None
	end_date: date | None
	dispatch_date: date | None


def schedule_cutting_rows(
	rows: list[CuttingRow], start_date: date | None, calendar: HolidayCalendar
) -> list[CuttingSchedule]:
	"""Duration = Qty / Target; the first dated row starts on `start_date`, every later one on WORKDAY.INTL(previous End, 1);
	End = WORKDAY.INTL(Start, Duration), Dispatch = WORKDAY.INTL(End, 1). Without `start_date` nothing is dated.
	A row without a target gets no dates and the next row chains from the last dated row."""
	previous_end = None
	results = []
	for row in rows:
		duration = (row.qty or 0) / row.target if row.target and row.target > 0 else None
		start = add_working_days(previous_end, 1, calendar) if previous_end else start_date
		if duration is None or start is None:
			results.append(CuttingSchedule(duration, start if duration is not None else None, None, None))
			continue
		end = add_working_days(start, duration, calendar)
		results.append(CuttingSchedule(duration, start, end, add_working_days(end, 1, calendar)))
		previous_end = end
	return results
