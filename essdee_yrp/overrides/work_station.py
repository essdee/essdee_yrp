from yrp.yrp.doctype.yrp_work_station.yrp_work_station import YRPWorkStation


class EssdeeWorkStation(YRPWorkStation):
	"""One default Work Station per Action (checked in `validate_default_action_work_station`), not one overall."""

	def validate_default_uniqueness(self):
		pass
