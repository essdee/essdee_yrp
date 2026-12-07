const DEFAULT_LOCATIONS = ["Machine Cutting", "Manual Cutting"];

/** Fills a Desk Select control with the Cutting Plan locations served by get_report_permissions. */
export function load_cutting_locations(control) {
    control.df.options = DEFAULT_LOCATIONS;
    control.set_options();
    frappe.call("essdee_yrp.cutting.reports.get_report_permissions").then((r) => {
        const locations = r.message?.cutting_locations;
        control.df.options = Array.isArray(locations) && locations.length ? locations : DEFAULT_LOCATIONS;
        control.set_options();
    });
}
