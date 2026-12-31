"""Essdee size range, packaging and sellable variants on Item templates."""
import frappe
from frappe import _
from frappe.utils import cint
from yrp import attribute_links as attribute_db

IPD_SETTINGS = 'SD YRP IPD Settings'
PIECE_UOM = 'Pieces'
PACKAGING_UOMS = (('Box', 'custom_pieces_per_box'), ('Carton', 'custom_pieces_per_carton'))
SIZE_SLOTS = tuple(f'size {index}' for index in range(1, 11))


def get_pack_out_settings():
    """Primary attribute, packing attribute and plain pack-out stage from IPD Settings."""
    settings = frappe._dict(
        primary=attribute_db.get_single_value(IPD_SETTINGS, 'default_primary_attribute'),
        packing=attribute_db.get_single_value(IPD_SETTINGS, 'default_packing_attribute'),
        stage=attribute_db.get_single_value(IPD_SETTINGS, 'default_pack_out_stage'),
    )
    if not (settings.primary and settings.packing and settings.stage):
        frappe.throw(_('Set Default Primary Attribute, Default Packing Attribute and Default Pack Out Stage in SD YRP IPD Settings.'))
    return settings


def sales_definition(template, size_range, size_type, values, settings):
    """Build size cells in Size Type slot order, without IO."""
    if not template.get('custom_size_range'):
        return None
    if template.get('primary_attribute') != settings.primary:
        raise ValueError(f'Size Range requires {settings.primary} as the Item template primary attribute.')
    if not size_range.get('size_type'):
        raise ValueError('Sales Size Range requires a Size Type.')
    selected = [r.get('attribute_value') for r in size_range.get('sizes') or []]
    if not selected or len(selected) != len(set(selected)) or None in selected:
        raise ValueError('Size Range must contain distinct, nonempty values.')
    cells, keys, used = [], set(), set()
    for row in size_type.get('fg_item_size_type_details') or []:
        key, link = row.get('size'), row.get('size_type_value')
        if not key and not link:
            continue
        if key not in SIZE_SLOTS or key in keys or (link and link in used):
            raise ValueError('Size Type must have distinct size 1 to size 10 slots and distinct values.')
        keys.add(key)
        if not link:
            continue
        used.add(link)
        if link in selected:
            cells.append({'key': key, 'link': link, 'value': values.get(link, link)})
    if set(selected) - used:
        raise ValueError('Every Size Range value must be mapped in its Size Type.')
    return {'size_type': size_range.size_type, 'cells': cells}


def load_sales_definition(template):
    if not template.get('custom_size_range'):
        return None
    settings = get_pack_out_settings()
    size_range = frappe.get_doc('SD YRP FG Item Size Range', template.custom_size_range)
    size_type = frappe.get_doc('SD YRP FG Item Size Type', size_range.size_type) if size_range.get('size_type') else frappe._dict()
    links = {r.attribute_value for r in size_range.sizes}
    links.update(r.size_type_value for r in size_type.get('fg_item_size_type_details') or [])
    values = {r.name: r.attribute_value for r in frappe.get_all('YRP Item Attribute Value',
        filters={'name': ['in', list(links)]}, fields=['name', 'attribute_value'])} if links else {}
    try:
        return sales_definition(template, size_range, size_type, values, settings)
    except ValueError as exc:
        frappe.throw(str(exc))


def get_range_size_labels(size_range):
    """Return the set of Size attribute_value labels defined on a SD YRP FG Item Size Range."""
    if not size_range:
        return set()
    links = frappe.get_all(
        'SD YRP FG Item Size',
        filters={'parent': size_range, 'parenttype': 'SD YRP FG Item Size Range'},
        pluck='attribute_value',
    )
    return {attribute_db.value(link) for link in links if link}


def _template_primary_attribute(template_name):
    primary = frappe.db.get_value('Item', template_name, 'primary_attribute')
    if primary:
        return primary
    return attribute_db.get_single_value(IPD_SETTINGS, 'default_primary_attribute') or 'Size'


def get_out_of_range_variants(template_name, size_range, *, only_enabled=True):
    """All variants of `template_name` (across all stages) whose Size is outside `size_range`."""
    if not template_name or not size_range:
        return []
    allowed = get_range_size_labels(size_range)
    if not allowed:
        return []
    primary = _template_primary_attribute(template_name)
    disabled_clause = 'and v.disabled = 0' if only_enabled else ''
    rows = frappe.db.sql(
        f"""
        select v.name as item, p.attribute_value as size
        from `tabItem` v
        join `tabItem Variant Attribute` p
            on p.parent = v.name and p.parenttype = 'Item'
            and p.parentfield = 'attributes' and p.attribute = %(primary)s
        where v.variant_of = %(template)s {disabled_clause}
        order by v.name asc
        """,
        {'template': template_name, 'primary': primary},
        as_dict=True,
    )
    return [row for row in rows if row.size and attribute_db.value(row.size) not in allowed]


def get_in_range_disabled_variants(template_name, size_range):
    """Disabled variants of `template_name` (across all stages) whose Size is inside `size_range`."""
    if not template_name or not size_range:
        return []
    allowed = get_range_size_labels(size_range)
    if not allowed:
        return []
    primary = _template_primary_attribute(template_name)
    rows = frappe.db.sql(
        """
        select v.name as item, p.attribute_value as size
        from `tabItem` v
        join `tabItem Variant Attribute` p
            on p.parent = v.name and p.parenttype = 'Item'
            and p.parentfield = 'attributes' and p.attribute = %(primary)s
        where v.variant_of = %(template)s and v.disabled = 1
        order by v.name asc
        """,
        {'template': template_name, 'primary': primary},
        as_dict=True,
    )
    return [row for row in rows if row.size and attribute_db.value(row.size) in allowed]


def audit_out_of_range_variants(csv_path=None):
    """Read-only audit of all enabled variants whose Size falls outside their template's custom_size_range.

    Usage:
        bench --site <site> execute essdee_yrp.product_sales.audit_out_of_range_variants \\
            --kwargs '{"csv_path": "/tmp/out_of_range_variants.csv"}'
    """
    import csv

    templates = frappe.get_all(
        'Item',
        filters={
            'has_variants': 1,
            'variant_of': ['is', 'not set'],
            'custom_size_range': ['is', 'set'],
            'disabled': 0,
        },
        fields=['name', 'item_name', 'custom_size_range', 'primary_attribute', 'dependent_attribute'],
        order_by='custom_size_range asc, name asc',
    )
    range_cache = {}
    findings = []
    for tpl in templates:
        sr = tpl.custom_size_range
        if sr not in range_cache:
            range_cache[sr] = get_range_size_labels(sr)
        allowed = range_cache[sr]
        if not allowed:
            continue
        out_rows = get_out_of_range_variants(tpl.name, sr, only_enabled=True)
        for row in out_rows:
            findings.append({
                'template': tpl.name,
                'item_name': tpl.item_name,
                'size_range': sr,
                'allowed_sizes': ', '.join(sorted(allowed)),
                'variant': row.item,
                'variant_size': row.size,
                'dependent_attribute': tpl.dependent_attribute,
            })

    if findings:
        variant_codes = [f['variant'] for f in findings]
        stock_map = {}
        if frappe.db.exists('DocType', 'YRP Bin'):
            for r in frappe.db.sql(
                """
                select item_code, sum(actual_qty) as qty
                from `tabYRP Bin`
                where item_code in %(codes)s
                group by item_code
                """,
                {'codes': tuple(variant_codes)},
                as_dict=True,
            ):
                stock_map[r.item_code] = float(r.qty or 0)

        open_order_map = {}
        if frappe.db.exists('DocType', 'YRP Sales Order Item'):
            for r in frappe.db.sql(
                """
                select i.item_code, sum(greatest(ifnull(i.qty, 0) - ifnull(i.delivered_qty, 0), 0)) as pending_qty
                from `tabYRP Sales Order Item` i
                join `tabYRP Sales Order` o on o.name = i.parent
                where i.item_code in %(codes)s
                  and o.docstatus = 1
                  and ifnull(o.status, '') not in ('Closed', 'Cancelled', 'Completed')
                group by i.item_code
                """,
                {'codes': tuple(variant_codes)},
                as_dict=True,
            ):
                open_order_map[r.item_code] = float(r.pending_qty or 0)

        price_map = {}
        for r in frappe.db.sql(
            """
            select item_code, count(*) as cnt
            from `tabItem Price`
            where item_code in %(codes)s
            group by item_code
            """,
            {'codes': tuple(variant_codes)},
            as_dict=True,
        ):
            price_map[r.item_code] = int(r.cnt or 0)

        stage_map = {}
        for r in frappe.get_all(
            'Item Variant Attribute',
            filters={'parent': ['in', variant_codes], 'parenttype': 'Item'},
            fields=['parent', 'attribute', 'attribute_value'],
            limit=0,
        ):
            stage_map.setdefault(r.parent, {})[r.attribute] = r.attribute_value

        for item in findings:
            dep_attr = item.pop('dependent_attribute')
            code = item['variant']
            item['stage'] = stage_map.get(code, {}).get(dep_attr, '') if dep_attr else ''
            item['yrp_stock_qty'] = stock_map.get(code, 0.0)
            item['open_order_qty'] = open_order_map.get(code, 0.0)
            item['item_price_count'] = price_map.get(code, 0)

    if csv_path:
        fieldnames = [
            'template', 'item_name', 'size_range', 'allowed_sizes',
            'variant', 'variant_size', 'stage',
            'yrp_stock_qty', 'open_order_qty', 'item_price_count',
        ]
        with open(csv_path, 'w', newline='', encoding='utf-8') as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(findings)

    affected_templates = len({f['template'] for f in findings})
    print(f'Found {len(findings)} enabled out-of-range variant(s) across {affected_templates} template(s).')
    if csv_path:
        print(f'Report written to: {csv_path}')
    return {
        'variant_count': len(findings),
        'template_count': affected_templates,
        'rows': findings,
    }


def cleanup_out_of_range_variants(dry_run=True, templates=None):
    """Disable enabled variants outside their template's custom_size_range.

    Run with dry_run=True first (default), then dry_run=False after reviewing the audit CSV.
    Optionally pass `templates=["Item A", ...]` to restrict cleanup to specific templates.
    """
    dry_run = bool(cint(dry_run)) if not isinstance(dry_run, bool) else dry_run
    if isinstance(templates, str):
        templates = frappe.parse_json(templates)
    report = audit_out_of_range_variants()
    rows = report['rows']
    if templates:
        allowed_templates = set(templates)
        rows = [r for r in rows if r['template'] in allowed_templates]

    if dry_run:
        print(f'[DRY RUN] Would disable {len(rows)} variant(s):')
        for r in rows[:25]:
            print(f"  - {r['variant']} (template={r['template']}, size={r['variant_size']}, range={r['size_range']}, stock={r['yrp_stock_qty']}, open_orders={r['open_order_qty']})")
        if len(rows) > 25:
            print(f'  ...and {len(rows) - 25} more')
        return {'dry_run': True, 'would_disable': len(rows), 'variants': [r['variant'] for r in rows]}

    disabled = []
    for r in rows:
        vdoc = frappe.get_doc('Item', r['variant'])
        if not cint(vdoc.disabled):
            vdoc.disabled = 1
            vdoc.save(ignore_permissions=True)
            disabled.append(r['variant'])
    frappe.db.commit()
    print(f'Disabled {len(disabled)} out-of-range variant(s).')
    return {'dry_run': False, 'disabled_count': len(disabled), 'variants': disabled}


@frappe.whitelist()
def get_variants_to_disable_for_size_range(item_name, size_range):
    """Preview enabled variants that would be disabled if `item_name` changes to `size_range`."""
    if not item_name or not size_range:
        return []
    item = frappe.get_doc('Item', item_name)
    item.check_permission('read')
    frappe.get_doc('SD YRP FG Item Size Range', size_range).check_permission('read')
    if not item.has_variants or item.variant_of:
        return []
    return get_out_of_range_variants(item_name, size_range, only_enabled=True)


def validate_variant_size_range(item):
    """Block creating or re-enabling a variant whose primary Size is outside its template's Size Range."""
    if not item.get('variant_of') or cint(item.get('disabled')):
        return
    template = frappe.db.get_value(
        'Item', item.variant_of, ['custom_size_range', 'primary_attribute'], as_dict=True
    )
    if not template or not template.custom_size_range:
        return
    primary = template.primary_attribute or attribute_db.get_single_value(IPD_SETTINGS, 'default_primary_attribute') or 'Size'
    variant_size = next(
        (attribute_db.value(r.attribute_value) for r in item.get('attributes') or [] if r.attribute == primary),
        None,
    )
    if not variant_size:
        return
    allowed = get_range_size_labels(template.custom_size_range)
    if allowed and variant_size not in allowed:
        frappe.throw(
            _(
                'Size {0} is outside template {1}\'s Size Range {2} ({3}). '
                'Variants can only be created or enabled within the template\'s Size Range.'
            ).format(
                frappe.bold(variant_size),
                frappe.bold(item.variant_of),
                frappe.bold(template.custom_size_range),
                ', '.join(sorted(allowed)),
            )
        )


def validate_range_removal(size_range):
    """Block removing a size from a Size Range if any linked template has enabled variants for that size."""
    if size_range.is_new():
        return
    from yrp.yrp_retail.pricing import lock_pricing_policy

    lock_pricing_policy()
    new_allowed = {
        attribute_db.value(r.attribute_value)
        for r in size_range.get('sizes') or []
        if r.get('attribute_value')
    }
    templates = frappe.get_all(
        'Item',
        filters={
            'custom_size_range': size_range.name,
            'has_variants': 1,
            'variant_of': ['is', 'not set'],
        },
        fields=['name', 'primary_attribute'],
    )
    if not templates:
        return
    default_primary = attribute_db.get_single_value(IPD_SETTINGS, 'default_primary_attribute') or 'Size'
    blocked_sizes = set()
    affected_templates = []
    for tpl in templates:
        primary = tpl.primary_attribute or default_primary
        rows = frappe.db.sql(
            """
            select distinct p.attribute_value as size
            from `tabItem` v
            join `tabItem Variant Attribute` p
                on p.parent = v.name and p.parenttype = 'Item'
                and p.parentfield = 'attributes' and p.attribute = %(primary)s
            where v.variant_of = %(template)s and v.disabled = 0
            """,
            {'template': tpl.name, 'primary': primary},
            as_dict=True,
        )
        outside = {attribute_db.value(r.size) for r in rows if r.size and attribute_db.value(r.size) not in new_allowed}
        if outside:
            blocked_sizes.update(outside)
            affected_templates.append(tpl.name)
    if blocked_sizes:
        sample = ', '.join(sorted(affected_templates)[:5])
        if len(affected_templates) > 5:
            sample += f' (+{len(affected_templates) - 5} more)'
        frappe.throw(
            _(
                'Cannot remove size(s) {0} from Size Range {1} because linked Item template(s) '
                'have enabled variants for those sizes: {2}. Disable those variants or change the '
                'template Size Range first.'
            ).format(
                frappe.bold(', '.join(sorted(blocked_sizes))),
                frappe.bold(size_range.name),
                sample,
            )
        )


def set_pieces_per_carton(item):
    item.custom_pieces_per_carton = cint(item.get('custom_pieces_per_box')) * cint(item.get('custom_box_per_carton'))


def validate_sales_template(item, method=None):
    """Derive packaging, enforce variant Size Range bounds, then check an Item template that carries a Size Range."""
    set_pieces_per_carton(item)
    if item.get('variant_of'):
        validate_variant_size_range(item)
        return
    before = item.get_doc_before_save()
    item.flags._old_size_range = before.get('custom_size_range') if before else None
    item.flags._size_range_changed = (not item.is_new()) and (item.flags._old_size_range != item.get('custom_size_range'))
    if not item.get('custom_size_range'):
        return
    if not item.has_variants or item.variant_of:
        frappe.throw(_('Size Range can be set only on an Item template.'))
    if frappe.db.get_value('Item Group', item.item_group, 'is_group') != 0:
        frappe.throw(_('Select a leaf Item Group for a sales Item template.'))
    if item.stock_uom != PIECE_UOM:
        frappe.throw(_('Sales Size Range requires {0} as the Item template stock UOM.').format(PIECE_UOM))
    if cint(item.get('custom_pieces_per_box')) <= 0 or cint(item.get('custom_box_per_carton')) <= 0:
        frappe.throw(_('Pieces Per Box and Box Per Carton must be greater than zero.'))
    for uom, field in PACKAGING_UOMS:
        row = next((r for r in item.uoms if r.uom == uom), None) or item.append('uoms', {'uom': uom})
        row.conversion_factor = cint(item.get(field))
    load_sales_definition(item)


def disable_out_of_range_variants_on_save(item, method=None):
    """Disable enabled variants outside the modified Size Range before ERPNext's update_variants runs."""
    if item.variant_of or not item.has_variants or not item.get('custom_size_range') or item.get('disabled'):
        return
    if not getattr(item.flags, '_size_range_changed', False):
        return
    ignore_perms = bool(item.flags.ignore_permissions)
    disabled_items = []
    for row in get_out_of_range_variants(item.name, item.custom_size_range, only_enabled=True):
        vdoc = frappe.get_doc('Item', row.item)
        vdoc.disabled = 1
        vdoc.save(ignore_permissions=ignore_perms)
        disabled_items.append(row.item)
    item.flags._disabled_out_of_range_variants = disabled_items


def ensure_size_variants(item, method=None, *, re_enable_in_range=False):
    """Create missing Size x pack-out stage variants and re-enable variants now inside the Size Range."""
    if item.variant_of or not item.has_variants or not item.get('custom_size_range') or item.get('disabled'):
        return []
    from yrp.yrp.doctype.yrp_item.yrp_item import build_variant_attributes, get_or_create_variant

    definition = load_sales_definition(item)
    settings = get_pack_out_settings()
    ignore_perms = (
        bool(item.flags.ignore_permissions)
        if isinstance(getattr(item.flags, 'ignore_permissions', False), (bool, int))
        else False
    )
    if not ignore_perms:
        frappe.has_permission('Item', 'create', throw=True)
    # create_variant copies from get_cached_doc; on_update runs before Frappe clears this template's cache.
    item.clear_cache()
    add_missing_size_values(item, settings.primary, definition['cells'])
    if getattr(item.flags, '_size_range_changed', False) is True or re_enable_in_range:
        from erpnext.controllers.item_variant import copy_attributes_to_variant
        from yrp.yrp.doctype.yrp_item.yrp_item import _YRP_VARIANT_IDENTITY_FIELDS
        import copy

        for row in get_in_range_disabled_variants(item.name, item.custom_size_range):
            vdoc = frappe.get_doc('Item', row.item)
            identity = {
                fieldname: copy.deepcopy(vdoc.get(fieldname))
                for fieldname in _YRP_VARIANT_IDENTITY_FIELDS
            }
            copy_attributes_to_variant(item, vdoc)
            for fieldname, value in identity.items():
                vdoc.set(fieldname, value)
            vdoc.disabled = 0
            vdoc.save(ignore_permissions=ignore_perms)
    return [
        get_or_create_variant(
            item.name,
            build_variant_attributes({settings.primary: cell['value']}, settings.stage, item)
            if item.get('dependent_attribute')
            else {settings.primary: cell['value']},
        )
        for cell in definition['cells']
    ]


def add_missing_size_values(item, attribute, cells):
    """Grow the template's own size mapping with new Size Range values; never remove."""
    from yrp.yrp.doctype.yrp_item_item_attribute_mapping.ownership import has_other_references

    row = next((r for r in item.attributes if r.attribute == attribute), None)
    if not row or not row.get('mapping'):
        return
    mapping = frappe.get_doc('YRP Item Item Attribute Mapping', row.mapping)
    current = {attribute_db.value(r.attribute_value) for r in mapping.get('values') or []}
    missing = [cell['link'] for cell in cells if cell['value'] not in current]
    if not current or not missing:
        return
    if has_other_references(mapping.name, item):
        frappe.throw(_('Item template {0} shares its {1} mapping; repair ownership first.').format(item.name, attribute))
    for link in missing:
        mapping.append('values', {'attribute_value': link})
    mapping.save()
    frappe.clear_document_cache('YRP Item Item Attribute Mapping', mapping.name)


def refresh_range_templates(size_range, method=None):
    for name in frappe.get_all('Item', filters={'custom_size_range': size_range.name, 'has_variants': 1,
            'variant_of': ['is', 'not set'], 'disabled': 0}, pluck='name'):
        ensure_size_variants(frappe.get_doc('Item', name), re_enable_in_range=True)


def is_sellable_stage(template, attributes, settings):
    """A variant of a template staged by the packing attribute sells only at the pack-out stage."""
    return template.get('dependent_attribute') != settings.packing or attributes.get(settings.packing) == settings.stage


def get_sellable_variants(template):
    """Enabled variants with the primary attribute and the pack-out stage, in Size Range order."""
    settings = get_pack_out_settings()
    rows = frappe.db.sql("""
        select v.name as item, p.attribute_value as size, v.custom_mrp as mrp
        from `tabItem` v
        join `tabItem Variant Attribute` p on p.parent = v.name and p.parenttype = 'Item'
            and p.parentfield = 'attributes' and p.attribute = %(primary)s
        join `tabItem Variant Attribute` k on k.parent = v.name and k.parenttype = 'Item'
            and k.parentfield = 'attributes' and k.attribute = %(packing)s and k.attribute_value = %(stage)s
        where v.variant_of = %(template)s and v.disabled = 0
        order by p.idx, v.name
    """, {'template': template, **settings}, as_dict=True)
    size_range = frappe.db.get_value('Item', template, 'custom_size_range')
    order = {}
    if size_range:
        links = frappe.get_all('SD YRP FG Item Size', filters={'parent': size_range, 'parenttype': 'SD YRP FG Item Size Range'},
            pluck='attribute_value', order_by='idx')
        order = {attribute_db.value(link): index for index, link in enumerate(links)}
    return sorted(rows, key=lambda row: order.get(row.size, len(order)))


def validate_slot_rows(rows, domains):
    """Empty slot values are allowed; set keys and values must be valid and distinct."""
    if not rows:
        raise ValueError('Size Type requires at least one size slot.')
    keys = set()
    values = set()
    for row in rows:
        key, value = row.get('size'), row.get('size_type_value')
        if not key and not value:
            continue
        if key not in SIZE_SLOTS:
            raise ValueError(f'Size Type slot {key!r} is not valid. Use one of size 1 to size 10.')
        if key in keys or (value and value in values):
            raise ValueError('Size Type requires distinct slots and distinct values.')
        if value and domains.get(value) != 'Size':
            raise ValueError('Size Type values must belong to the Size attribute.')
        keys.add(key)
        if value:
            values.add(value)


def validate_range_rows(rows, domains, coverage=None):
    selected=[row.get('attribute_value') for row in rows]
    if not selected or len(selected) != len(set(selected)) or any(not value for value in selected):
        raise ValueError('Size Range requires distinct, nonempty size values.')
    if any(domains.get(value) != 'Size' for value in selected):
        raise ValueError('Size Range values must belong to the Size attribute.')
    if coverage is not None and set(selected)-coverage:
        raise ValueError('Every Size Range value must have a slot in its Size Type.')


def size_value_domains(links):
    return {r.name:r.attribute_name for r in frappe.get_all('YRP Item Attribute Value',
        filters={'name':['in',list(links)]},fields=['name','attribute_name'])} if links else {}


class EssdeeSalesItemMixin:
    def update_variants(self):
        """Propagate template fields only to enabled variants when a Size Range is set.

        ERPNext's `Variant Field` includes `disabled`, so updating all variants would
        silently re-enable disabled variants (including out-of-range variants) whenever
        the template is saved.
        """
        if not self.get('custom_size_range'):
            return super().update_variants()
        if self.flags.dont_update_variants or frappe.db.get_single_value(
            'Item Variant Settings', 'do_not_update_variants'
        ):
            return
        if not self.has_variants:
            return
        from yrp.yrp.doctype.yrp_item.yrp_item import update_yrp_variants

        variants = frappe.db.get_all(
            'Item',
            fields=['item_code'],
            filters={'variant_of': self.name, 'disabled': 0},
        )
        if not variants:
            return
        if len(variants) <= 30:
            update_yrp_variants(variants, self, publish_progress=False)
            frappe.msgprint(_('Item Variants updated'))
        else:
            frappe.enqueue(
                'yrp.yrp.doctype.yrp_item.yrp_item.update_yrp_variants',
                variants=variants,
                template=self,
                now=frappe.in_test,
                timeout=600,
                enqueue_after_commit=True,
            )
