// Copyright (c) 2024, Essdee and contributors
// For license information, please see license.txt

frappe.ui.form.on("SD YRP Action Master", {
    refresh(frm){
        $(".layout-side-section").css("display", "none")
        $(frm.fields_dict['action_master_html'].wrapper).html("")
        frm.action_detail = new frappe.production.ui.ActionDetail(frm.fields_dict['action_master_html'].wrapper)
        const action_data = frm.doc.__onload?.action_data || copied_action_data(frm.doc)
        if(action_data){
            frm.doc['action_data'] = action_data['data']
            frm.action_detail.load_data(action_data['data'], action_data['previous'])
        }
        if(frm.doc.workflow_state == 'Approved'){
            frm.add_custom_button("Create Template", ()=> {
                let d = new frappe.ui.Dialog({
                    title: "Are you sure want to Create Action Master Template",
                    primary_action_label: "Yes",
                    secondary_action_label: "No",
                    primary_action(){
                        d.hide()
                        frappe.call({
                            method: "essdee_yrp.essdee_yrp.doctype.sd_yrp_action_master.sd_yrp_action_master.create_master_template",
                            args: {
                                doc_name: frm.doc.name,
                            },
                            freeze: true,
                            freeze_message: "Creating Action Master",
                            callback: function(){
                                frappe.msgprint("Action Master Template Created")
                            }
                        })
                    },
                    secondary_action(){
                        d.hide()
                    }
                })
                d.show()
            })
        }
    },
    validate(frm){
        if(frm.action_detail){
            let data = frm.action_detail.get_data()
            frm.doc['action_details'] = data
        }
    },
    action_master_template(frm){
        if(frm.doc.action_master_template){
            frappe.call({
                method: "essdee_yrp.essdee_yrp.doctype.sd_yrp_action_master.sd_yrp_action_master.get_template_details",
                args: {
                    "template": frm.doc.action_master_template,
                },
                callback: function(r){
                    let d =  new frappe.ui.Dialog({
                        title: "Update Lead time if any changes required",
                        size: "extra-large",
                        fields: [
                            {
                                "fieldname": "template_html",
                                "fieldtype": "HTML"
                            }
                        ],
                        primary_action_label: 'Update Action Master',
                        secondary_action_label: 'Close',
                        primary_action(){
                            let data = frm.action_master_detail.get_data()
                            frm.dirty()
                            frm.doc['action_details'] = data
                            frm.action_detail = null
                            frm.save()
                            d.hide()
                        },
                        secondary_action(){
                            d.hide()
                        }
                    })
                    frm.action_master_detail = new frappe.production.ui.ActionDetail(d.fields_dict['template_html'].wrapper)
                    frm.action_master_detail.load_data(r.message, [], true)
                    d.show()
                }
            })
        }
    }
});

// Duplicate and Amend copy the hidden step tables without __onload.
function copied_action_data(doc){
    if(!doc.__islocal || !(doc.details || []).length) return null
    const data = doc.details.map((row) => ({
        action: row.action,
        lead_time: row.lead_time,
        department: row.department,
        dependent_action: (doc.action_master_dependent_details || []).filter((dep) => dep.action === row.action).map((dep) => dep.dependent_action),
    }))
    return { data, previous: doc.details.map((row) => ({ option: row.action, id: row.action })) }
}
