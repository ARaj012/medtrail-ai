// Local test: family mode (manage-family + patient_id on get-records, get-report-file, create-upload,
// process-report, confirm-values). Synthetic users only.
// Run from backend/:   node tests/family.test.mjs   (real OCR container on 8001, USE_MOCK_OCR=false)
import { adminSelect, check, finish, fn, makeUser, textPdf, uploadFile } from "./helpers.mjs";

const parent = await makeUser("patient");
const child = await makeUser("patient");
const stranger = await makeUser("patient");
const doctor = await makeUser("doctor");
const fam = (u, body) => fn("manage-family", u.token, body);

// ---------- invitation
let r = await fam(parent, { action: "invite", email: child.email, can_upload: false });
const link = r.body?.i_share?.[0];
check("parent invites child (pending, view only)", r.status === 200 && link?.status === "pending" && link.can_upload === false &&
  link.other_email === child.email, JSON.stringify(r.body));
r = await fam(parent, { action: "invite", email: child.email });
check("same invitation twice refused (409)", r.status === 409 && r.body?.error === "already_invited", JSON.stringify(r.body));
r = await fam(parent, { action: "invite", email: parent.email });
check("cannot invite yourself (400)", r.status === 400 && r.body?.error === "self_family");
r = await fam(parent, { action: "invite", email: "not-an-email" });
check("bad email refused (400)", r.status === 400);
r = await fn("manage-family", doctor.token, { action: "list" });
check("a doctor account cannot use family mode (403)", r.status === 403);

// ---------- before accepting: nothing visible
r = await fam(child, { action: "list" });
const invite = r.body?.shared_with_me?.[0];
check("child sees the pending invitation, without the parent's id", invite?.status === "pending" && invite.patient_id === null &&
  invite.other_email === parent.email, JSON.stringify(r.body));
r = await fn("get-records", child.token, { patient_id: parent.id });
check("no access before accepting (403)", r.status === 403 && r.body?.error === "no_family_access", JSON.stringify(r.body));
r = await fam(stranger, { action: "accept", link_id: link.id, label: "Papa" });
check("a stranger cannot accept someone else's invitation (404)", r.status === 404 && r.body?.error === "invite_not_found");
r = await fam(child, { action: "accept", link_id: link.id, label: "" });
check("accept needs a label (400)", r.status === 400 && r.body?.error === "invalid_label");
r = await fam(child, { action: "accept", link_id: link.id, label: "Papa 9876543210" });
check("label with digits refused (400)", r.status === 400);

// ---------- accepted: view only
r = await fam(child, { action: "accept", link_id: link.id, label: "Papa" });
const active = r.body?.shared_with_me?.[0];
check("child accepts", r.status === 200 && active?.status === "active" && active.patient_id === parent.id && active.label === "Papa", JSON.stringify(r.body));
r = await fn("get-records", child.token, { patient_id: parent.id });
check("child sees parent's records (viewer family)", r.status === 200 && r.body.viewer === "family", `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
r = await fn("get-records", child.token, {});
check("child's own record still works (viewer patient)", r.status === 200 && r.body.viewer === "patient");
r = await fn("get-records", stranger.token, { patient_id: parent.id });
check("stranger refused (403)", r.status === 403);
r = await fn("get-records", child.token, { patient_id: "not-a-uuid" });
check("bad patient_id refused (400)", r.status === 400);
r = await fn("create-upload", child.token, { content_type: "application/pdf", patient_id: parent.id });
check("view-only member cannot upload (403)", r.status === 403 && r.body?.error === "no_family_access", JSON.stringify(r.body));

// ---------- parent allows upload
r = await fam(child, { action: "set_upload", link_id: link.id, can_upload: true });
check("child cannot give themself upload rights (404)", r.status === 404);
r = await fam(parent, { action: "set_upload", link_id: link.id, can_upload: true });
check("parent allows upload", r.status === 200 && r.body.i_share[0].can_upload === true);
r = await fn("create-upload", child.token, { content_type: "application/pdf", patient_id: parent.id });
check("child creates an upload for the parent", r.status === 200 && r.body.file_path.startsWith(`${parent.id}/`), JSON.stringify(r.body));
const up = r.body;
await uploadFile(up.file_path, up.upload_token, textPdf(["SYNTHETIC LAB", "Report Date: 20/11/2026", "Hemoglobin 11.0 g/dL 12.0 - 15.5",
  "Dengue NS1 Antigen   Negative"]), "application/pdf");
r = await fn("process-report", stranger.token, { report_id: up.report_id, patient_id: parent.id });
check("stranger cannot read the parent's report (403)", r.status === 403);
r = await fn("process-report", child.token, { report_id: up.report_id });
check("without patient_id the child's own account is used: not found (404)", r.status === 404);
r = await fn("process-report", child.token, { report_id: up.report_id, patient_id: parent.id });
check("child reads the report for the parent", r.status === 200 && r.body.test_results.length === 1 &&
  r.body.qualitative_results?.[0]?.result === "negative", JSON.stringify(r.body));
r = await fn("confirm-values", child.token, { report_id: up.report_id, patient_id: parent.id, test_results: r.body.test_results,
  qualitative_results: r.body.qualitative_results.map(({ test_name, result, detail, test_date, lab_name }) => ({ test_name, result, detail, test_date, lab_name })) });
check("child confirms for the parent", r.status === 200 && r.body.saved === 1 && r.body.qualitative_saved === 1, JSON.stringify(r.body));
const rows = await adminSelect("test_results", `report_id=eq.${up.report_id}&select=patient_id`);
check("values saved in the PARENT's record", rows.length === 1 && rows[0].patient_id === parent.id, JSON.stringify(rows));
r = await fn("get-report-file", child.token, { report_id: up.report_id });
check("child opens the parent's report file", r.status === 200 && !!r.body.signed_url);
r = await fn("get-report-file", stranger.token, { report_id: up.report_id });
check("stranger: report looks missing (404)", r.status === 404);

// ---------- the parent's access log shows the family member
r = await fn("get-audit-log", parent.token, {});
const fe = (r.body?.entries ?? []).filter((e) => e.actor_role === "family");
const actions = new Set(fe.map((e) => e.action));
check("parent's log shows family views and upload, with the member's email",
  ["family_view_records", "family_upload", "family_read_report", "family_confirm_values", "family_view_file"].every((a) => actions.has(a)) &&
  fe.every((e) => e.family_email === child.email), JSON.stringify([...actions]));

// ---------- ending
r = await fam(parent, { action: "end", link_id: link.id });
check("parent removes the child", r.status === 200 && r.body.i_share.length === 0);
r = await fn("get-records", child.token, { patient_id: parent.id });
check("access gone at once (403)", r.status === 403);
r = await fam(child, { action: "end", link_id: link.id });
check("ending again: not found (404)", r.status === 404);
r = await fam(parent, { action: "invite", email: child.email });
check("parent can invite again later", r.status === 200 && r.body.i_share[0].status === "pending" && r.body.i_share[0].can_upload === false);
r = await fam(child, { action: "decline", link_id: r.body.i_share[0].id });
check("child declines", r.status === 200 && r.body.shared_with_me.length === 0);
r = await fam(parent, { action: "list" });
check("declined invitation disappears from the parent's list", r.status === 200 && r.body.i_share.length === 0);

finish();
