'use client';
import { useEffect, useState } from 'react';
type Row = { id: string; name: string; state: string; dataset_id: string | null; created_at: string };
export function AccountHistory() {
  const [rows, setRows] = useState<Row[]>([]); const [error, setError] = useState(''); const [loaded, setLoaded] = useState(false);
  const [page, setPage] = useState(1); const [total, setTotal] = useState(0);
  useEffect(() => {
    const c = new AbortController(); fetch(`/api/v1/uploads?page=${page}`, { cache: 'no-store', signal: c.signal }).then(async r => {
      if (!r.ok) throw new Error('Import history could not be loaded.'); return r.json();
    }).then(x => { setRows(x.data.rows); setTotal(x.data.total); setLoaded(true); }).catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => c.abort();
  }, [page]);
  async function original(id: string) {
    const r = await fetch(`/api/v1/uploads/${id}`, { cache: 'no-store' }); const b = await r.json();
    if (r.ok) window.location.assign(b.data.url); else setError('Original workbook unavailable.');
  }
  async function remove(id: string) {
    const r = await fetch(`/api/v1/uploads/${id}`, { method: 'DELETE' });
    if (r.ok) setRows(prev => prev.map(x => x.id === id ? { ...x, state: 'deleted' } : x)); else setError('Deletion could not finish. Retry to clean up.');
  }
  return <section aria-label="Import history">{error ? <p role="alert">{error}</p> : null}{!loaded && !error ? <p>Loading history…</p> : null}{loaded && rows.length === 0 ? <p>No private imports yet.</p> : null}<ul>{rows.map(r => <li key={r.id}><strong>{r.name}</strong><p>{r.state} · {new Date(r.created_at).toLocaleString()}</p>{r.dataset_id ? <button onClick={() => { localStorage.setItem('processlens.activeDatasetId', r.dataset_id!); window.location.replace('/'); }}>Analyze dataset</button> : null}{r.state === 'committed' ? <button onClick={() => original(r.id)}>Download original</button> : null}{r.state !== 'deleted' ? <button onClick={() => remove(r.id)}>Delete original file</button> : null}</li>)}</ul><nav aria-label="History pages"><button disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</button><span> Page {page} · {total} imports </span><button disabled={page * 50 >= total} onClick={() => setPage(p => p + 1)}>Next</button></nav><p>Deleting an original file keeps its import history and computed dataset. Download links expire after 30 seconds.</p></section>;
}
