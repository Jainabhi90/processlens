'use client';
import { useEffect, useState } from 'react';
type Row = { id: string; name: string; state: string; dataset_id: string | null; created_at: string };
export function AccountHistory() {
  const [rows, setRows] = useState<Row[]>([]); const [error, setError] = useState(''); const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const c = new AbortController(); fetch('/api/v1/uploads', { cache: 'no-store', signal: c.signal }).then(async r => {
      if (!r.ok) throw new Error('Import history could not be loaded.'); return r.json();
    }).then(x => { setRows(x.data); setLoaded(true); }).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => c.abort();
  }, []);
  async function original(id: string) {
    const r = await fetch(`/api/v1/uploads/${id}`, { cache: 'no-store' }); const b = await r.json();
    if (r.ok) window.location.assign(b.data.url); else setError('Original workbook unavailable.');
  }
  async function remove(id: string) {
    const r = await fetch(`/api/v1/uploads/${id}`, { method: 'DELETE' });
    if (r.ok) setRows(prev => prev.map(x => x.id === id ? { ...x, state: 'deleted' } : x)); else setError('Deletion could not finish. Retry to clean up.');
  }
  return <section aria-label="Import history">{error ? <p role="alert">{error}</p> : null}{!loaded && !error ? <p>Loading history…</p> : null}{loaded && rows.length === 0 ? <p>No private imports yet.</p> : null}<ul>{rows.map(r => <li key={r.id}><strong>{r.name}</strong><p>{r.state} · {new Date(r.created_at).toLocaleString()}</p>{r.dataset_id ? <p>Dataset {r.dataset_id}</p> : null}{r.state === 'committed' ? <button onClick={() => original(r.id)}>Download original</button> : null}{r.state !== 'deleted' ? <button onClick={() => remove(r.id)}>Delete original file</button> : null}</li>)}</ul><p>Deleting an original file keeps its import history and computed dataset. Download links expire after 30 seconds.</p></section>;
}
