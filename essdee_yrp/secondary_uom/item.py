from essdee_yrp.secondary_uom.rule import get_secondary_uom_stages, validate_secondary_uom_rows


class SecondaryUOMItemMixin:
	"""Item keeps its Secondary UOMs in the secondary_uoms table."""

	def _validate_secondary_uom(self):
		super()._validate_secondary_uom()
		self.adopt_legacy_secondary_uom()
		validate_secondary_uom_rows(self.get("secondary_uoms"), get_secondary_uom_stages(self))

	def adopt_legacy_secondary_uom(self):
		"""Writers of the retired single field land in the table as its Default row."""
		legacy = self.get("secondary_unit_of_measure")
		if not legacy:
			return
		if not self.get("secondary_uoms"):
			self.append("secondary_uoms", {"uom": legacy, "is_default": 1})
		self.secondary_unit_of_measure = None


def validate_item_master_template(doc, method=None):
	validate_secondary_uom_rows(doc.get("secondary_uoms"), get_secondary_uom_stages(doc))
