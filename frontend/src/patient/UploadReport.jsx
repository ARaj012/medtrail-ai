import { useState } from "react";
import { call, supabase, ApiError } from "../api.js";
import { ErrorBox, RangeBadge, rangeStatus, Spinner } from "../ui.jsx";

const TYPES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_MB = 10;

// Upload -> read (OCR) -> check and correct -> confirm. Nothing is saved as a result until the
// patient presses "Confirm and save".
export default function UploadReport({ onDone }) {
  const [file, setFile] = useState(null);
  const [reportDate, setReportDate] = useState("");
  const [facility, setFacility] = useState("");
  const [description, setDescription] = useState("");
  const [stage, setStage] = useState("pick"); // pick | uploading | reading | readfail | confirm | saving | done
  const [reportId, setReportId] = useState(null);
  const [extracted, setExtracted] = useState(null);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState(null);
  const [savedCount, setSavedCount] = useState(0);

  async function read(id) {
    setError(null);
    setStage("reading");
    const data = await call("process-report", { report_id: id });
    setExtracted(data);
    setRows(
      (data.test_results ?? []).map((r) => ({
        ...r,
        value: r.value ?? "",
        unit: r.unit ?? "",
        ref_low: r.ref_low ?? "",
        ref_high: r.ref_high ?? "",
        test_date: r.test_date ?? data.report_date ?? "",
        lab_name: r.lab_name ?? data.lab_name ?? "",
      })),
    );
    setStage("confirm");
  }

  async function upload(e) {
    e.preventDefault();
    setError(null);
    if (!file) return setError({ message: "Choose a PDF or photo first." });
    if (!TYPES.includes(file.type)) return setError({ message: "Only PDF, JPEG or PNG files are accepted." });
    if (file.size > MAX_MB * 1024 * 1024) return setError({ message: `The file is larger than ${MAX_MB} MB.` });
    let uploaded = false;
    try {
      setStage("uploading");
      const body = { content_type: file.type };
      if (reportDate) body.report_date = reportDate;
      if (facility.trim()) body.facility = facility.trim();
      if (description.trim()) body.description = description.trim();
      const up = await call("create-upload", body);
      setReportId(up.report_id);
      const { error: storageError } = await supabase.storage
        .from("reports")
        .uploadToSignedUrl(up.file_path, up.upload_token, file, { contentType: file.type });
      if (storageError) throw new ApiError("upload_failed", "The file could not be uploaded: " + storageError.message);
      uploaded = true;
      await read(up.report_id);
    } catch (err) {
      setError(err);
      setStage(uploaded ? "readfail" : "pick");
    }
  }

  async function retryRead() {
    try {
      await read(reportId);
    } catch (err) {
      setError(err);
      setStage("readfail");
    }
  }

  const edit = (i, k) => (e) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: e.target.value, edited: true } : r)));
  const remove = (i) => setRows(rows.filter((_, j) => j !== i));
  const addRow = () =>
    setRows([
      ...rows,
      {
        test_name: "",
        value: "",
        unit: "",
        ref_low: "",
        ref_high: "",
        test_date: extracted?.report_date ?? "",
        lab_name: extracted?.lab_name ?? "",
        needs_review: true,
      },
    ]);

  async function confirm() {
    setError(null);
    const unchecked = rows.filter((r) => r.needs_review && !r.edited).map((r) => r.test_name);
    if (unchecked.length && !window.confirm(`${unchecked.length} row(s) are still marked “Please check” (${unchecked.join(", ")}). Save anyway?`)) return;
    setStage("saving");
    try {
      const data = await call("confirm-values", {
        report_id: reportId,
        test_results: rows.map((r) => ({
          test_name: String(r.test_name).trim(),
          value: r.value === "" ? null : Number(r.value),
          unit: String(r.unit).trim(),
          ref_low: r.ref_low === "" ? null : Number(r.ref_low),
          ref_high: r.ref_high === "" ? null : Number(r.ref_high),
          test_date: r.test_date,
          lab_name: String(r.lab_name ?? "").trim() || null,
        })),
      });
      setSavedCount(data.saved);
      setStage("done");
    } catch (err) {
      setError(err);
      setStage("confirm");
    }
  }

  if (stage === "done") {
    return (
      <section className="card" aria-labelledby="up-title">
        <h1 id="up-title">Saved ✓</h1>
        <p className="ok" role="status">
          {savedCount} result(s) from report {reportId} are saved.
        </p>
        <div className="note">
          <strong>What happens next</strong>
          <ol>
            <li>Open the <strong>Dashboard</strong> and press <strong>Analyse</strong>.</li>
            <li>You get, at once: values outside the printed range, how each test changed across your reports, and
              screening estimates (where enough data exists).</li>
            <li>A summary in simple words (English or हिन्दी) follows; every sentence names the report it comes from.</li>
          </ol>
          <p className="small muted">The more reports you add over time, the more useful the trends become.</p>
        </div>
        <div className="row">
          <button type="button" onClick={onDone}>
            Go to dashboard
          </button>
        </div>
      </section>
    );
  }

  if (stage === "confirm" || stage === "saving") {
    const reviewCount = rows.filter((r) => r.needs_review && !r.edited).length;
    const outside = rows
      .map((r) => ({ name: r.test_name, s: rangeStatus(r.value, r.ref_low, r.ref_high) }))
      .filter((x) => x.s === "low" || x.s === "high");
    return (
      <section className="card" aria-labelledby="confirm-title">
        <h1 id="confirm-title">Check your values</h1>
        <p className="small muted">
          Step 2 of 3: <strong>check</strong> the numbers below against your paper → <strong>Confirm and save</strong> →
          then open the Dashboard and press <strong>Analyse</strong> for trends and a simple summary.
        </p>
        {rows.length > 0 && (
          <p role="status">
            <strong>{rows.length}</strong> test result(s) found.{" "}
            {outside.length === 0
              ? "All are within the range printed on your report."
              : <>
                  <strong>{outside.length}</strong> outside the printed range:{" "}
                  {outside.map((x) => `${x.name} (${x.s})`).join(", ")}.
                </>}{" "}
            <span className="small muted">This compares numbers only; it is not a diagnosis.</span>
          </p>
        )}
        <p>
          Compare every row with your paper report and correct anything that is wrong. Rows marked{" "}
          <span className="badge warn">Please check</span> were hard to read. Report <strong>{reportId}</strong>
          {extracted?.lab_name ? ` · ${extracted.lab_name}` : ""}
          {extracted?.report_date ? ` · ${extracted.report_date}` : ""}
        </p>
        {extracted?.method && extracted.source !== "mock" && (
          <p className="small muted">
            Read by: {{ pdf_text: "copying the text of a digital PDF (exact)", pdf_ocr: "OCR of a scanned PDF", image_ocr: "OCR of a photo" }[extracted.method] ?? extracted.method}.
            {extracted.method !== "pdf_text" && " Photos and scans can be misread: check every number."}
          </p>
        )}
        {extracted?.source === "mock" && (
          <p className="note">Test mode: the backend returned fixed synthetic values (mock OCR), not values read from your file.</p>
        )}
        {reviewCount > 0 && (
          <p className="warn-text" role="status">
            {reviewCount} row(s) need your attention.
          </p>
        )}
        {extracted?.warnings?.length > 0 && (
          <div className="warnbox" role="note">
            <strong>Warnings</strong>
            <ul>
              {extracted.warnings.map((w, i) => (
                <li key={i}>{typeof w === "string" ? w : (w.message ?? JSON.stringify(w))}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="table-wrap">
          <table className="edit-table">
            <caption className="sr-only">Extracted test values, editable</caption>
            <thead>
              <tr>
                <th scope="col">Test</th>
                <th scope="col">Value</th>
                <th scope="col">Unit</th>
                <th scope="col">Range low</th>
                <th scope="col">Range high</th>
                <th scope="col">Date</th>
                <th scope="col">vs printed range</th>
                <th scope="col">Reading</th>
                <th scope="col">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={r.needs_review && !r.edited ? "review" : ""}>
                  <td>
                    <input aria-label={`Row ${i + 1} test name`} value={r.test_name} onChange={edit(i, "test_name")} />
                    {r.raw_name && r.raw_name !== r.test_name && <div className="small muted">Printed as: {r.raw_name}</div>}
                  </td>
                  <td>
                    <input aria-label={`Row ${i + 1} value`} className="num" inputMode="decimal" value={r.value} onChange={edit(i, "value")} />
                  </td>
                  <td>
                    <input aria-label={`Row ${i + 1} unit`} className="unit" value={r.unit} onChange={edit(i, "unit")} />
                  </td>
                  <td>
                    <input aria-label={`Row ${i + 1} range low`} className="num" inputMode="decimal" value={r.ref_low} onChange={edit(i, "ref_low")} />
                  </td>
                  <td>
                    <input aria-label={`Row ${i + 1} range high`} className="num" inputMode="decimal" value={r.ref_high} onChange={edit(i, "ref_high")} />
                  </td>
                  <td>
                    <input aria-label={`Row ${i + 1} date`} type="date" value={r.test_date} onChange={edit(i, "test_date")} />
                  </td>
                  <td>
                    <RangeBadge value={r.value} low={r.ref_low} high={r.ref_high} />
                  </td>
                  <td>
                    {r.needs_review ? (
                      r.edited ? (
                        <span className="badge okb">Checked</span>
                      ) : (
                        <>
                          <span className="badge warn">Please check</span>
                          <button
                            type="button"
                            className="secondary small-btn check-btn"
                            aria-label={`Row ${i + 1} ${r.test_name}: the value matches my paper`}
                            onClick={() => setRows(rows.map((x, j) => (j === i ? { ...x, edited: true } : x)))}
                          >
                            ✓ It's correct
                          </button>
                        </>
                      )
                    ) : (
                      <span className="badge okb">OK</span>
                    )}
                    {r.confidence != null && <div className="small muted">read {Math.round(r.confidence * 100)}%</div>}
                  </td>
                  <td>
                    <button type="button" className="secondary small-btn" onClick={() => remove(i)} aria-label={`Remove row ${i + 1}`}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {extracted?.unmatched_lines?.length > 0 && (
          <details>
            <summary>Lines we could not match to a known test ({extracted.unmatched_lines.length})</summary>
            <ul className="small">
              {extracted.unmatched_lines.map((l, i) => (
                <li key={i}>{typeof l === "string" ? l : JSON.stringify(l)}</li>
              ))}
            </ul>
          </details>
        )}
        <div className="row">
          <button type="button" className="secondary" onClick={addRow}>
            + Add a row
          </button>
          <button type="button" onClick={confirm} disabled={stage === "saving" || rows.length === 0}>
            {stage === "saving" ? "Saving…" : "Confirm and save"}
          </button>
        </div>
        <ErrorBox error={error} />
      </section>
    );
  }

  return (
    <section className="card" aria-labelledby="up-title">
      <h1 id="up-title">Upload a lab report</h1>
      <p className="muted">PDF or photo (JPEG/PNG), up to {MAX_MB} MB. Use synthetic test reports only.</p>
      <form onSubmit={upload} className="grid">
        <div className="span2">
          <label htmlFor="file">Report file</label>
          <input id="file" type="file" accept=".pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </div>
        <div>
          <label htmlFor="rdate">Report date (optional)</label>
          <input id="rdate" type="date" value={reportDate} onChange={(e) => setReportDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="fac">Lab / hospital (optional)</label>
          <input id="fac" value={facility} onChange={(e) => setFacility(e.target.value)} />
        </div>
        <div className="span2">
          <label htmlFor="desc">Description (optional, no names or phone numbers)</label>
          <input id="desc" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="span2">
          <button type="submit" disabled={stage === "uploading" || stage === "reading"}>
            Upload and read
          </button>
        </div>
      </form>
      {stage === "uploading" && <Spinner label="Uploading…" />}
      {stage === "reading" && (
        <Spinner label={file?.type === "application/pdf" ? "Reading your report…" : "Reading the photo (this can take about a minute)…"} />
      )}
      <ErrorBox error={error} onRetry={stage === "readfail" ? retryRead : undefined} />
    </section>
  );
}
