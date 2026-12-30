# Copyright (c) 2023, Essdee and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document

from yrp.attribute_links import value as _attribute_value
from yrp.attribute_values import get_mapping_document
from yrp.yrp.doctype.yrp_item.yrp_item import _create_dependent_attribute_mapping
from yrp.yrp.doctype.yrp_item_dependent_attribute_mapping.yrp_item_dependent_attribute_mapping import (
	get_dependent_attribute_details,
)
from yrp.yrp.doctype.yrp_item_item_attribute_mapping.ownership import (
	cleanup_owner_mappings,
	ensure_owned_mappings,
)

PREFILL_FIELDS = {
	"stock_uom": "default_unit_of_measure",
	"secondary_unit_of_measure": "secondary_unit_of_measure",
	"primary_attribute": "primary_attribute",
	"dependent_attribute": "dependent_attribute",
	"dependent_attribute_mapping": "dependent_attribute_mapping",
}


class SDYRPFGItemMasterTemplate(Document):
	"""Standalone Essdee FG Item Master Template using the YRP attribute mapping contract."""

	def onload(self):
		"""Load attribute list and dependent attribute details into __onload."""
		self._load_attribute_list()
		self._load_dependent_attribute()

	def _load_attribute_list(self):
		"""Load each attribute's mapping values into __onload.attr_list."""
		attribute_list = []
		for attribute in self.attributes:
			attribute_doc = frappe.get_doc("Item Attribute", attribute.attribute)
			if attribute_doc.numeric_values:
				continue

			mapped_values = []
			if attribute.mapping:
				mapping_doc = get_mapping_document(attribute.mapping)
				mapped_values = mapping_doc.values

			attribute_list.append(
				{
					"name": attribute.name,
					"attr_name": attribute.attribute,
					"attr_values_link": attribute.mapping,
					"attr_values": mapped_values,
					"doctype": "YRP Item Item Attribute Mapping",
				}
			)

		self.set_onload("attr_list", attribute_list)

	def _load_dependent_attribute(self):
		"""Load dependent attribute details into __onload.dependent_attribute."""
		dependent_attribute = {}
		if self.dependent_attribute and self.dependent_attribute_mapping:
			dependent_attribute = get_dependent_attribute_details(self.dependent_attribute_mapping)
		self.set_onload("dependent_attribute", dependent_attribute)

	def prefill_item(self, item):
		"""Copy this template's UOM, attribute, and parameter defaults onto a new Item."""
		for item_field, template_field in PREFILL_FIELDS.items():
			if self.get(template_field):
				item.set(item_field, self.get(template_field))
		if self.uom_conversion_details:
			item.set(
				"uoms",
				[
					{"uom": row.uom, "conversion_factor": row.conversion_factor}
					for row in self.uom_conversion_details
				],
			)
		if self.attributes:
			item.has_variants = 1
			item.set(
				"attributes",
				[{"attribute": row.attribute, "mapping": row.mapping} for row in self.attributes],
			)
		if self.additional_parameters:
			item.set(
				"additional_parameters",
				[
					{
						"additional_parameter_key": row.additional_parameter_key,
						"additional_parameter_value": row.additional_parameter_value,
					}
					for row in self.additional_parameters
				],
			)

	def validate(self):
		self._validate_default_uom()
		self._validate_primary_attribute()
		self._duplicate_mappings_on_create()
		self._ensure_attribute_mappings_exist()
		self._validate_dependent_attribute()

	def on_update(self):
		cleanup_owner_mappings(self)

	def after_delete(self):
		cleanup_owner_mappings(self, deleted=True)

	def _validate_default_uom(self):
		"""Ensure default UOM is not a secondary-only UOM."""
		if not self.default_unit_of_measure:
			return
		secondary_only = frappe.get_value("UOM", self.default_unit_of_measure, "secondary_only")
		if secondary_only:
			frappe.throw(f"{self.default_unit_of_measure} can only be used as Secondary UOM")

	def _validate_primary_attribute(self):
		"""Ensure primary attribute is in the attribute list."""
		if not self.primary_attribute:
			return
		attribute_names = [attr.attribute for attr in self.attributes]
		if self.primary_attribute not in attribute_names:
			frappe.throw("Default Attribute must be in Attribute List")

	def _duplicate_mappings_on_create(self):
		"""Retain the independent lifecycle of the dependent-attribute mapping."""
		if not self.get("__islocal"):
			return

		if self.dependent_attribute and self.dependent_attribute_mapping:
			original = frappe.get_doc(
				"YRP Item Dependent Attribute Mapping", self.dependent_attribute_mapping
			)
			copy = frappe.copy_doc(original)
			copy.save()
			self.dependent_attribute_mapping = copy.name
		elif not self.dependent_attribute and self.dependent_attribute_mapping:
			self.dependent_attribute_mapping = None

	def _ensure_attribute_mappings_exist(self):
		"""Allocate missing maps and separate snapshots from every other owner."""
		ensure_owned_mappings(self)

	def _validate_dependent_attribute(self):
		"""Validate dependent attribute setup."""
		if not self.dependent_attribute:
			if self.dependent_attribute_mapping:
				frappe.delete_doc("YRP Item Dependent Attribute Mapping", self.dependent_attribute_mapping)
				self.dependent_attribute_mapping = None
			return

		dependent_attr_values = []
		found = False
		for attribute in self.get("attributes"):
			if attribute.attribute == self.dependent_attribute:
				found = True
				mapping = get_mapping_document(attribute.mapping)
				if not mapping.values:
					frappe.throw(
						f"Please set {self.dependent_attribute} values before setting it as Dependent Attribute"
					)
				dependent_attr_values = [_attribute_value(v.attribute_value) for v in mapping.values]
				break

		if not found:
			frappe.throw(f"{self.dependent_attribute} is not in the attribute list")
		if not self.primary_attribute:
			frappe.throw("Please set Primary Attribute for this Item")

		if not self.dependent_attribute_mapping:
			self.dependent_attribute_mapping = _create_dependent_attribute_mapping(
				self, dependent_attr_values
			)


FGItemMasterTemplate = SDYRPFGItemMasterTemplate
