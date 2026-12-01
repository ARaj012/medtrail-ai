// Local test of get-report-file (short-lived links to uploaded reports). Synthetic data only.
// Run from backend/:   node tests/file-viewer.test.mjs
import { readFileSync } from "node:fs";
import { check, finish, fn, makeUser, uploadFile } from "./helpers.mjs";

const pdf = readFileSync("../ocr-service/test-data/generated/A-R10_digital.pdf");
const patient = await makeUser("patient");
const other = await makeUser("patient");
const doctor = await makeUser("doctor");

let r = await fn("create-upload", patient.token, { content_type: "application/pdf" });
const { report_id, file_path, upload_token } = r.body;
const noFile = (await fn("create-upload", patient.token, { content_type: "application/pdf" })).body.report_id;
await uploadFile(file_path, upload_token, pdf, "application/pdf");

// 1. Owner gets a working link
r = await fn("get-report-file", patient.token, { report_id });
check("patient gets a link (200)", r.status === 200 && typeof r.body?.signed_url === "string", JSON.stringify(r.body));
const url = r.body?.signed_url ?? "";
const file = await fetch(url);
const bytes = Buffer.from(await file.arrayBuffer());
check("the link opens the exact uploaded file", file.ok && bytes.equals(pdf), `${file.status} ${bytes.length} bytes`);

// 2. The link expires after 5 minutes (read from the signed token itself)
const token = new URL(url).searchParams.get("token") ?? "";
const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString() || "{}");
check("link expires 300 s after it is made", claims.exp - claims.iat === 300 && r.body?.expires_in === 300, JSON.stringify(claims));
check("link is for this one file only", claims.url === `reports/${file_path}`, claims.url);

// 3. Tampering with the link fails
const bad = url.replace(/token=([^&]+)/, (_m, t) => `token=${t.slice(0, -4)}AAAA`);
check("a changed link is refused", !(await fetch(bad)).ok);
const otherPath = url.replace(encodeURI(file_path), encodeURI(`${other.id}/${report_id}.pdf`));
check("the token cannot open another path", !(await fetch(otherPath)).ok);

// 4. The bucket is not public
const publicTry = await fetch(url.split("/object/sign/")[0] + `/object/public/reports/${file_path}`);
check("no public URL for the file", !publicTry.ok, `${publicTry.status}`);

// 5. Download variant
r = await fn("get-report-file", patient.token, { report_id, download: true });
const dl = await fetch(r.body?.signed_url ?? "");
check("download=true asks the browser to save the file", /attachment/i.test(dl.headers.get("content-disposition") ?? ""), dl.headers.get("content-disposition"));

// 6. Others are refused
r = await fn("get-report-file", other.token, { report_id });
check("another patient -> 404 (no hint it exists)", r.status === 404, `${r.status}`);
r = await fn("get-report-file", doctor.token, { report_id });
check("unverified doctor -> 403", r.status === 403, `${r.status}`);
r = await fn("get-report-file", null, { report_id });
check("no login -> 401", r.status === 401, `${r.status}`);
r = await fn("get-report-file", patient.token, { report_id: "../../etc/passwd" });
check("malformed report_id -> 400", r.status === 400, `${r.status}`);
r = await fn("get-report-file", patient.token, { report_id: noFile });
check("report with no uploaded file -> 409", r.status === 409, `${r.status} ${JSON.stringify(r.body)}`);

finish();
