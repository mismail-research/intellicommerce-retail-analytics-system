import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Papa from 'papaparse';
import api from '../api';
import { getActiveDataset, setActiveDataset } from '../datasetStore';

function guessColumn(cols, patterns) {
  return cols.find(c => patterns.some(p => c.toLowerCase().replace(/\s/g, '').includes(p))) || cols[0] || '';
}
const fmtSize = b => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
import { DataRoad } from '../components/ModuleVisuals';
import Glyph from '../components/Glyph';
import UploadHolo from '../components/UploadHolo';
import { useSfxOn } from '../sfx';

const STEPS = ['Uploading file', 'Saving on the server', 'Cleaning & building baskets', 'Ready to mine'];

export default function Upload() {
  const [file, setFile] = useState(null);
  const [columns, setColumns] = useState([]);
  const [preview, setPreview] = useState([]);
  const [txnCol, setTxnCol] = useState('');
  const [productCol, setProductCol] = useState('');
  const [drag, setDrag] = useState(false);
  const [step, setStep] = useState(-1);      // -1 idle, 0..3 progress
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  useSfxOn(step, s => (s >= 0 ? 'data' : null));
  useSfxOn(!!done, d => (d ? 'success' : null));
  const inputRef = useRef(null);
  const active = getActiveDataset();

  const readFile = f => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.csv')) { setErr('Please choose a .csv file (in Excel: Save As → CSV).'); return; }
    setErr(''); setDone(null); setStep(-1); setFile(f);
    Papa.parse(f, {
      header: true, preview: 8, skipEmptyLines: true,
      complete: r => {
        const cols = Object.keys(r.data[0] || {});
        setColumns(cols);
        setPreview(r.data);
        setTxnCol(guessColumn(cols, ['invoice', 'transaction', 'order', 'basket']));
        setProductCol(guessColumn(cols, ['description', 'product', 'item', 'name']));
      },
    });
  };

  const onDrop = e => { e.preventDefault(); setDrag(false); readFile(e.dataTransfer.files?.[0]); };

  const upload = async () => {
    if (!file || !txnCol || !productCol) return;
    setErr(''); setStep(0); setProgress(0);
    try {
      const fd = new FormData();
      fd.append('file', file); fd.append('txn_col', txnCol); fd.append('product_col', productCol);
      const { data } = await api.post('/upload', fd, {
        onUploadProgress: ev => ev.total && setProgress(Math.round((ev.loaded / ev.total) * 100)),
      });
      setStep(1);
      const dataset = { filename: data.filename, csv_path: data.path, txn_col: txnCol, product_col: productCol, size: data.size };
      setActiveDataset(dataset);
      setStep(2);
      const { data: pre } = await api.post('/preprocess', { csv_path: data.path, txn_col: txnCol, product_col: productCol });
      setStep(3);
      setDone({ ...dataset, original: file.name, ...pre });
    } catch (e) {
      setErr(e.response?.data?.error || e.message);
      setStep(-1);
    }
  };

  const busy = step >= 0 && step < 3;

  return (
    <div className="space-y-5">
      {active && !done && (
        <div className="rec-results-head">
          <div className="flex items-center gap-3">
            <span className="rec-cat" aria-hidden="true"><Glyph name="folder" /></span>
            <div>
              <p className="text-[12.5px] font-semibold uppercase tracking-[0.16em] text-teal-300">Currently active dataset</p>
              <p className="text-sm text-white">{active.filename}</p>
            </div>
          </div>
        </div>
      )}

      {/* Drop zone */}
      <div
        className={`up-drop up-green ${drag ? 'is-drag' : ''} ${file ? 'has-file' : ''}`}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
        onClick={() => !busy && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
        aria-label="Choose or drop a CSV file"
      >
        <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={e => readFile(e.target.files?.[0])} />
        {file ? (
          <div className="flex items-center gap-4">
            <span className="up-file-icon" aria-hidden="true"><Glyph name="file" size={30} /></span>
            <div className="text-left">
              <p className="text-base font-semibold text-white">{file.name}</p>
              <p className="text-xs text-slate-400">{fmtSize(file.size)} · {columns.length} columns detected · click to choose another file</p>
            </div>
          </div>
        ) : (
          <div className="ug">
            <UploadHolo />
            <div className="ug-text">
              <p className="ug-kicker"><span className="ug-live" /> {drag ? 'RELEASE TO UPLOAD' : 'DATA UPLINK READY'}</p>
              <p className="ug-title">Drag & drop a transaction CSV here</p>
              <p className="ug-sub">or <span className="ug-browse">browse your files</span> · up to 100 MB</p>
              <div className="ug-chips"><span>.csv only</span><span>invoice + product columns</span><span>preview before saving</span></div>
            </div>
          </div>
        )}
      </div>

      <DataRoad step={step} hasFile={!!file} done={!!done} />

      {err && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-200">{err}</p>}

      {columns.length > 0 && !done && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          {/* Column mapping */}
          <div className="rec-panel space-y-4">
            <div>
              <p className="text-sm font-semibold text-white">Map your columns</p>
              <p className="text-xs text-slate-400">We guessed them from the header names. Change them if needed.</p>
            </div>
            {[['Invoice / transaction ID', txnCol, setTxnCol, '🧾'], ['Product name', productCol, setProductCol, '🏷️']].map(([label, val, set, icon]) => (
              <div key={label}>
                <label className="mb-1 block text-xs font-medium text-slate-300">{icon} {label}</label>
                <select value={val} onChange={e => set(e.target.value)} className="input-field" disabled={busy}>
                  {columns.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            ))}
            {txnCol === productCol && <p className="text-xs text-amber-300">The two columns should be different.</p>}

            {step >= 0 ? (
              <ol className="space-y-2 pt-1">
                {STEPS.map((s, i) => (
                  <li key={s} className={`up-step ${i < step ? 'is-done' : ''} ${i === step ? 'is-active' : ''}`}>
                    <span className="rec-step-dot">{i < step ? '✓' : i + 1}</span>
                    <span className="flex-1">{s}{i === 0 && step === 0 ? ` · ${progress}%` : ''}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <button type="button" onClick={upload} disabled={busy || txnCol === productCol} className="rec-run w-full">⬆ Upload & prepare</button>
            )}
          </div>

          {/* Preview */}
          <div className="rec-panel min-w-0">
            <p className="mb-3 text-sm font-semibold text-white">Preview <span className="font-normal text-slate-500">· first {preview.length} rows</span></p>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr>{columns.map(c => (
                  <th key={c} className={c === txnCol ? 'up-col-txn' : c === productCol ? 'up-col-prod' : ''}>
                    {c}{c === txnCol ? ' · ID' : c === productCol ? ' · product' : ''}
                  </th>))}</tr></thead>
                <tbody>{preview.map((row, i) => (
                  <tr key={i} style={{ animation: `rec-card-in 0.3s ease ${i * 40}ms both` }}>
                    {columns.map(c => <td key={c} className={`max-w-[200px] truncate ${c === txnCol || c === productCol ? 'text-white' : 'text-slate-400'}`}>{row[c]}</td>)}
                  </tr>))}</tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {done && (
        <div className="rec-stage !min-h-[18rem] fade-in">
          <div className="up-success" aria-hidden="true">✓</div>
          <h3 className="mt-5 text-lg font-semibold text-white">{done.original} is ready</h3>
          <p className="mt-1 text-sm text-slate-400">
            {done.total_transactions?.toLocaleString()} baskets · {done.total_products?.toLocaleString()} products · {done.total_rows?.toLocaleString()} rows after cleaning
          </p>
          <div className="mt-5 flex gap-3">
            <Link to="/analyze" className="rec-run">⚡ Mine it on Analyze</Link>
            <button type="button" className="btn-secondary text-sm" onClick={() => { setFile(null); setColumns([]); setPreview([]); setDone(null); setStep(-1); }}>Upload another</button>
          </div>
        </div>
      )}

      {/* Template help */}
      <div className="rec-panel flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-semibold text-white">Need the right format?</p>
          <p className="text-xs text-slate-400">One row per product line: an invoice/transaction ID column plus a product name column. Optional: Quantity, Price, CustomerID, InvoiceDate.</p>
        </div>
        <a href="/templates/intellicommerce_upload_template.csv" download="intellicommerce_upload_template.csv" className="btn-secondary shrink-0 text-xs">⬇ Download template</a>
      </div>
    </div>
  );
}
