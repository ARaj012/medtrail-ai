// manage-family (owner: Member 2): family mode, both sides, for a logged-in PATIENT account.
//
// Parent side (the patient whose records are shared):
//   { "action": "invite", "email": "son@example.com", "can_upload": false }
//   { "action": "set_upload", "link_id": "<uuid>", "can_upload": true }
//   { "action": "end", "link_id": "<uuid>" }              remove a member or withdraw an invitation
// Member side (the son / daughter, logged in with the invited email):
//   { "action": "accept", "link_id": "<uuid>", "label": "Papa" }   label = what you call them, not a full name
//   { "action": "decline", "link_id": "<uuid>" }
//   { "action": "end", "link_id": "<uuid>" }              stop helping (leave)
// Both:
//   { "action": "list" }  (default)
// Response { "i_share": [ {id, other_email, status, can_upload, created_at, accepted_at} ],
//            "shared_with_me": [ {id, patient_id, other_email, status, can_upload, label, created_at, accepted_at} ] }
// Errors:  400 invalid_input / invalid_email / self_family / invalid_label, 401, 403 email_not_confirmed /
//          not_patient_account, 404 link_not_found / invite_not_found, 409 already_invited / too_many_family
// Logged:  family_invited, family_accepted, family_declined, family_ended, family_upload_changed
// The invited person must have their OWN patient account with the invited email. No email is sent:
// the parent tells them to log in and open the Family page.

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { requireUuid } from "../_security/security.ts";

const ERRORS: Record<string, [number, string]> = {
  patient_not_found: [404, "Patient not found."],
  invalid_email: [400, "email must be a valid email address."],
  self_family: [400, "You cannot add yourself as a family member."],
  already_invited: [409, "This person is already invited or already has access."],
  too_many_family: [409, "You can have at most 5 family members. Remove one first."],
  email_not_confirmed: [403, "Your email address is not confirmed. Log in with an email code first."],
  invite_not_found: [404, "This invitation is not waiting for your answer any more."],
  not_patient_account: [403, "Only a patient account can accept. Log in with a patient account that uses the invited email."],
  invalid_label: [400, "Write what you call this person (1-30 characters, e.g. Papa or Mummy)."],
  invalid_input: [400, "The request is not valid."],
};

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await adminClient().rpc(fn, args);
  if (error) {
    const known = ERRORS[error.message];
    if (known) throw new HttpError(known[0], error.message, known[1]);
    throw new Error(`${fn}_failed`);
  }
  return data as T;
}

const bool = (v: unknown, field: string) => {
  if (typeof v !== "boolean") throw new HttpError(400, "invalid_input", `${field} must be true or false.`);
  return v;
};

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const body = await readJson(req).catch(() => ({} as Record<string, unknown>));
  const action = body.action ?? "list";

  if (action === "invite") {
    if (typeof body.email !== "string" || body.email.length > 254) {
      throw new HttpError(400, "invalid_email", "email must be a valid email address.");
    }
    await rpc("family_invite", { p_patient: caller.userId, p_email: body.email, p_can_upload: body.can_upload === true });
  } else if (action === "set_upload") {
    const ok = await rpc<boolean>("family_set_upload", {
      p_patient: caller.userId, p_link: requireUuid(body.link_id, "link_id"), p_can_upload: bool(body.can_upload, "can_upload"),
    });
    if (!ok) throw new HttpError(404, "link_not_found", "No such family member in your account.");
  } else if (action === "end") {
    const ok = await rpc<boolean>("family_end", { p_user: caller.userId, p_link: requireUuid(body.link_id, "link_id") });
    if (!ok) throw new HttpError(404, "link_not_found", "No such family link.");
  } else if (action === "accept" || action === "decline") {
    const label = typeof body.label === "string" ? body.label : "";
    if (action === "accept" && (/[@\d]/.test(label) || label.trim().length > 30)) {
      throw new HttpError(400, "invalid_label", ERRORS.invalid_label[1]);
    }
    await rpc("family_respond", {
      p_user: caller.userId, p_link: requireUuid(body.link_id, "link_id"), p_accept: action === "accept", p_label: label,
    });
  } else if (action !== "list") {
    throw new HttpError(400, "invalid_input", "action must be list, invite, set_upload, end, accept or decline.");
  }

  const rows = await rpc<Record<string, unknown>[]>("family_list", { p_user: caller.userId });
  const iShare = rows.filter((r) => r.direction === "i_share")
    .map(({ id, other_email, status, can_upload, created_at, accepted_at }) =>
      ({ id, other_email, status, can_upload, created_at, accepted_at }));
  const sharedWithMe = rows.filter((r) => r.direction === "shared_with_me")
    .map(({ id, patient_id, other_email, status, can_upload, member_label, created_at, accepted_at }) =>
      // a pending invitation does not reveal the parent's patient id yet
      ({ id, patient_id: status === "active" ? patient_id : null, other_email, status, can_upload,
         label: member_label, created_at, accepted_at }));
  return json({ i_share: iShare, shared_with_me: sharedWithMe });
}));
