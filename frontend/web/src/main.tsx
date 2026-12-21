import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard, Package, Monitor, Database, Settings as SettingsIcon,
  Activity, Play, Plus, Minus, Upload, Star, LogOut, Phone
} from 'lucide-react';
import {
  api, money, type Product, type Settings, type Manifest,
  type Dashboard, type ProductPage, type SqlSource, type DbObject
} from './api';
import './style.css';

const STORE_NAME = 'CMD Fashion Wholesale';
const WHATSAPP_NUMBERS = [
  '+263 78 320 2128',
  '+263 77 841 4493',
  '+27 732 092 479',
  '+27 745 224 339',
];

const query = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });
const icons = [LayoutDashboard, Package, Play, Monitor, Database, Activity, SettingsIcon];
const menu = ['Overview', 'Products', 'Demo Controls', 'Display Studio', 'Database Setup', 'Activity', 'Settings'];
const lower = (s: string) => s.toLowerCase().replaceAll(' ', '-');

function WhatsAppIcon({ size = 14 }: { size?: number }) {
  return (
    <span className="wa-dot" aria-hidden="true">
      <Phone size={size} strokeWidth={2.4} />
    </span>
  );
}

function App() {
  return (
    <QueryClientProvider client={query}>
      <BrowserRouter>
        <Routes>
          <Route path="/display" element={<Tv />} />
          <Route path="*" element={<Admin />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

function useRefresh() {
  const qc = useQueryClient();
  useEffect(() => {
    const stream = new EventSource('/api/events');
    stream.addEventListener('refresh', () => qc.invalidateQueries());
    const timer = setInterval(() => qc.invalidateQueries(), 15000);
    return () => { stream.close(); clearInterval(timer); };
  }, [qc]);
}

function Admin() {
  const qc = useQueryClient();
  const location = useLocation();
  const [tab, setTab] = useState('Overview');
  const status = useQuery({ queryKey: ['auth'], queryFn: () => api<{ setup: boolean; authenticated: boolean }>('/auth/status') });
  useRefresh();

  useEffect(() => {
    const found = menu.find(x => '/admin/' + lower(x) === location.pathname);
    if (found) setTab(found);
  }, [location.pathname]);

  if (status.isLoading) return <div className="center cmd-chevron-bg">Loading studio…</div>;
  if (!status.data?.authenticated) {
    return <Auth setup={!!status.data?.setup} onDone={() => qc.invalidateQueries({ queryKey: ['auth'] })} />;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-slot">
          <img className="sidebar-logo" src="/brand/cmd-logo-dark.png" alt={STORE_NAME} />
        </div>
        <nav>
          {menu.map((name, i) => {
            const Icon = icons[i];
            return (
              <button
                key={name}
                className={'nav-item ' + (tab === name ? 'active' : '')}
                onClick={() => { setTab(name); window.history.replaceState({}, '', `/admin/${lower(name)}`); }}
              >
                <Icon size={18} />{name}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <span className="demo-pill">CMD STUDIO</span>
          <button className="nav-item" onClick={async () => { await api('/auth/logout', 'POST'); qc.clear(); qc.invalidateQueries(); }}>
            <LogOut size={18} />Sign out
          </button>
        </div>
      </aside>
      <main className="content">
        <div className="page-head">
          <div>
            <div className="eyebrow">CMD FASHION WHOLESALE / {tab.toUpperCase()}</div>
            <h1>{tab}</h1>
          </div>
          <a className="button brand" href="/display" target="_blank" rel="noreferrer">
            <Monitor size={18} />Open TV Preview
          </a>
        </div>
        {tab === 'Overview' ? <Overview /> :
          tab === 'Products' ? <Products /> :
          tab === 'Demo Controls' ? <DemoControls /> :
          tab === 'Display Studio' ? <Studio /> :
          tab === 'Database Setup' ? <DatabaseSetup /> :
          tab === 'Activity' ? <ActivityPage /> : <SettingsPage />}
      </main>
    </div>
  );
}

function Auth({ setup, onDone }: { setup: boolean; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [phase, setPhase] = useState(setup ? 'setup' : 'login');

  return (
    <div className="auth-screen cmd-chevron-bg">
      <form
        className="auth-card"
        onSubmit={async e => {
          e.preventDefault();
          setError('');
          try {
            await api(phase === 'setup' ? '/auth/setup' : '/auth/login', 'POST', { password });
            if (phase === 'setup') { setPhase('login'); setPassword(''); }
            else onDone();
          } catch (x) { setError((x as Error).message); }
        }}
      >
        <img className="auth-logo" src="/brand/cmd-logo-light.png" alt={STORE_NAME} />
        <div className="eyebrow">DISPLAY STUDIO / ADMIN</div>
        <h1>{phase === 'setup' ? 'Set up your studio' : 'Welcome back'}</h1>
        <p>{phase === 'setup' ? 'Create the administrator password to begin. The demo inventory is ready.' : 'Sign in to manage inventory and store displays.'}</p>
        <label>
          Password
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={phase === 'setup' ? 12 : 1} required autoFocus />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="button brand">{phase === 'setup' ? 'Create administrator' : 'Sign in'}</button>
      </form>
    </div>
  );
}

function Overview() {
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/dashboard') });
  if (isLoading || !data) return <div className="panel">Loading inventory…</div>;
  const s = data.stats;
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">{data.settings.storeName}</div>
          <h2>Show what is ready to sell.</h2>
          <p>Live wholesale stock updates flow straight from the studio to every in-store screen.</p>
        </div>
        <a className="button brand" href="/display" target="_blank" rel="noreferrer">
          Preview display <Monitor size={18} />
        </a>
      </section>
      <div className="metrics">
        {[
          ['Total styles', s.total],
          ['Ready to advertise', s.eligible],
          ['In stock', s.inStock],
          ['Out of stock', s.outOfStock],
          ['Low stock', s.lowStock],
          ['With images', s.withImages],
          ['Featured', s.featured],
          ['Inventory', data.settings.mode === 'demo' ? 'Demo' : 'Live'],
        ].map(([label, value]) => (
          <div className="metric" key={label as string}>
            <div className="eyebrow">{label}</div>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="columns">
        <div className="panel">
          <h2>Recent activity</h2>
          <EventList events={data.recent} />
        </div>
        <div className="panel">
          <h2>Quick demo controls</h2>
          <p>Open the TV preview and sell out a featured style. It leaves the screen automatically and returns when restocked.</p>
          <DemoButtons compact />
        </div>
      </div>
    </>
  );
}

function EventList({ events }: { events: Dashboard['recent'] }) {
  return events.length ? (
    <div>
      {events.map(e => (
        <div className="event" key={e.id}>
          <time>{new Date(e.at).toLocaleString()}</time>
          <strong>{e.type.replaceAll('_', ' ')}</strong>
          <span>{e.detail}</span>
        </div>
      ))}
    </div>
  ) : <div className="empty">No recent changes.</div>;
}

function Products() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') });
  const products = useQuery({ queryKey: ['products', search, page], queryFn: () => api<ProductPage>(`/products?q=${encodeURIComponent(search)}&page=${page}`) });
  const demo = settings.data?.mode === 'demo';

  useEffect(() => {
    const term = q.trim();
    const timer = window.setTimeout(() => {
      setSearch(term.length >= 3 ? term : '');
      setPage(1);
    }, term.length >= 3 || term.length === 0 ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [q]);

  async function stock(action: string, id: number) {
    try { await api('/simulate', 'POST', { action, id }); qc.invalidateQueries(); }
    catch (e) { alert((e as Error).message); }
  }
  async function feature(p: Product) {
    try { await api(`/products/${p.id}/advertising`, 'PATCH', { featured: !p.featured }); qc.invalidateQueries(); }
    catch (e) { alert((e as Error).message); }
  }
  async function upload(p: Product, file: File) {
    if (file.size > 5_000_000) { alert('Image must be under 5 MB'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try { await api(`/products/${p.id}/image`, 'POST', { data: reader.result }); qc.invalidateQueries(); }
      catch (e) { alert((e as Error).message); }
    };
    reader.readAsDataURL(file);
  }

  return (
    <>
      <div className="toolbar">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Type 3+ characters to search style, SKU or category" />
        {q.trim().length > 0 && q.trim().length < 3 && <span className="muted">Type {3 - q.trim().length} more character{q.trim().length === 2 ? '' : 's'}</span>}
        <span className="pill">{products.data?.total || 0} products</span>
        {!demo && <span className="pill orange">Inventory and pricing are read-only in live mode</span>}
      </div>
      <div className="products">
        {products.data?.items.map(p => (
          <article className="product" key={p.id}>
            <div className="photo"><img src={p.image || undefined} alt={p.name} /></div>
            <div className="product-body">
              <div className="product-tags">
                <span className={'pill ' + (p.stock < 5 ? 'orange' : '')}>{p.stock} available</span>
                {p.featured && <span className="pill featured">Featured</span>}
              </div>
              <h3>{p.name}</h3>
              <div className="muted">{p.sku} · {p.category} · {p.sizes.join(', ')}</div>
              <div className="price">{money(p.price_cents, settings.data?.currency || 'USD')}</div>
              <div className="product-actions">
                {demo && <>
                  <button onClick={() => stock('sale', p.id)}><Minus size={15} /></button>
                  <button onClick={() => stock('restock', p.id)}><Plus size={15} /></button>
                  <button onClick={() => stock('sellout', p.id)}>Sell out</button>
                </>}
                <button onClick={() => feature(p)}><Star size={15} />{p.featured ? 'Unfeature' : 'Feature'}</button>
                <label className="upload"><Upload size={15} /> Photo<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; if (f) upload(p, f); }} /></label>
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="pagination">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {products.data?.pages || 1}</span>
        <button disabled={page >= (products.data?.pages || 1)} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </>
  );
}

function DemoButtons({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient();
  const products = useQuery({ queryKey: ['featured'], queryFn: () => api<ProductPage>('/products?page=1') });
  const p = products.data?.items.find(x => x.featured) || products.data?.items[0];
  const actions: [string, string][] = [
    ['sale', 'Simulate Sale'],
    ['sellout', 'Sell Out Featured'],
    ['restock', 'Restock Product'],
    ['new', 'Add New Arrival'],
    ['price', 'Change Price'],
    ['disconnect', 'Disconnect Inventory'],
    ['reconnect', 'Restore Connection'],
    ['reset', 'Reset Demo'],
  ];
  return (
    <div className="action-grid">
      {actions.slice(0, compact ? 3 : undefined).map(([action, label]) => (
        <button
          className={'button ' + (action === 'disconnect' || action === 'reset' ? 'danger' : action === 'sellout' ? 'brand' : 'outlined')}
          key={action}
          onClick={async () => {
            if (action === 'reset' && !confirm('Reset the fictional demo inventory?')) return;
            try { await api('/simulate', 'POST', { action, id: p?.id }); qc.invalidateQueries(); }
            catch (e) { alert((e as Error).message); }
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function DemoControls() {
  return (
    <div className="panel">
      <h2>Change the story in one click</h2>
      <p>Use these controls while the TV preview is open. Demo inventory is fictional and isolated from live data.</p>
      <DemoButtons />
    </div>
  );
}

function Studio() {
  const qc = useQueryClient();
  const { data: s } = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') });
  const [template, setTemplate] = useState('auto');
  const [threshold, setThreshold] = useState(5);
  useEffect(() => { if (s) { setTemplate(s.template); setThreshold(s.threshold); } }, [s]);

  return (
    <div className="columns">
      <div className="panel">
        <h2>Display Studio</h2>
        <p>Choose the layout and minimum stock required for advertising on CMD displays.</p>
        <label>
          Template
          <select value={template} onChange={e => setTemplate(e.target.value)}>
            {[
              ['auto', 'Automatic rotation'],
              ['grid', 'Product grid'],
              ['spotlight', 'Product spotlight'],
              ['collection', 'Collection showcase'],
              ['new', 'New arrivals'],
            ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>
          Minimum advertising stock
          <input type="number" min={1} max={1000} value={threshold} onChange={e => setThreshold(Number(e.target.value))} />
        </label>
        <button className="button brand" onClick={async () => { await api('/settings', 'PATCH', { template, threshold }); qc.invalidateQueries(); }}>
          Save display
        </button>
      </div>
      <div className="panel">
        <h2>Live preview</h2>
        <iframe className="preview" src="/display" title="TV preview" />
      </div>
    </div>
  );
}

function ActivityPage() {
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/dashboard') });
  return (
    <div className="panel">
      <h2>Inventory events</h2>
      <EventList events={data?.recent || []} />
    </div>
  );
}

function SettingsPage() {
  const qc = useQueryClient();
  const { data: s } = useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/settings') });
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [age, setAge] = useState(120);
  useEffect(() => { if (s) { setName(s.storeName); setCurrency(s.currency); setAge(s.maxAgeSeconds); } }, [s]);

  return (
    <div className="columns">
      <div className="panel form-panel">
        <h2>Store settings</h2>
        <label>Business name<input value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Currency<input value={currency} maxLength={3} onChange={e => setCurrency(e.target.value.toUpperCase())} /></label>
        <label>Maximum inventory age, seconds<input type="number" min={15} max={3600} value={age} onChange={e => setAge(Number(e.target.value))} /></label>
        <button className="button brand" onClick={async () => { await api('/settings', 'PATCH', { storeName: name, currency, maxAgeSeconds: age }); qc.invalidateQueries(); }}>
          Save settings
        </button>
        <p className="muted" style={{ marginTop: 14 }}>When inventory becomes stale, every TV switches to the branded CMD Fashion Wholesale fallback screen with store contact numbers.</p>
      </div>
      <div className="panel">
        <h2>Brand identity</h2>
        <div className="brand-card-preview">
          <img className="brand-preview-logo" src="/brand/cmd-logo-light.png" alt={STORE_NAME} />
          <div className="swatches">
            <span className="swatch"><i style={{ background: '#F54F09' }} />#F54F09 Orange</span>
            <span className="swatch"><i style={{ background: '#3C3C3C' }} />#3C3C3C Charcoal</span>
            <span className="swatch"><i style={{ background: '#F6F6F6' }} />#F6F6F6 Light</span>
            <span className="swatch"><i style={{ background: '#2FAB29' }} />#2FAB29 WhatsApp</span>
          </div>
          <div>
            <div className="eyebrow" style={{ marginBottom: 8 }}>Display contact numbers</div>
            <div className="contact-list">
              {WHATSAPP_NUMBERS.map(n => (
                <div className="contact-chip" key={n}>
                  <WhatsAppIcon size={12} />
                  <span>{n}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const connectionSchema = z.object({
  name: z.string().min(1), host: z.string().min(1), database: z.string().min(1),
  instance: z.string().optional(), port: z.number().int().min(1).max(65535).optional(),
  integratedSecurity: z.boolean(), username: z.string().optional(), password: z.string().optional(),
  encrypt: z.boolean(), trustServerCertificate: z.boolean(), timeoutSeconds: z.number().int().min(1).max(30),
});
type Connection = z.infer<typeof connectionSchema>;
type Mapping = {
  productSchema: string; productObject: string; idColumn: string; nameColumn: string;
  skuColumn: string | null; barcodeColumn: string | null; categoryColumn: string | null;
  priceColumn: string | null; activeColumn: string | null; colorColumn: string | null;
  sizeColumn: string | null; stockSchema: string; stockObject: string;
  stockJoinColumn: string; stockQuantityColumn: string; warehouseColumn: string | null;
  warehouseValue: string | null;
};
const emptyMapping: Mapping = {
  productSchema: '', productObject: '', idColumn: '', nameColumn: '', skuColumn: null,
  barcodeColumn: null, categoryColumn: null, priceColumn: null, activeColumn: null,
  colorColumn: null, sizeColumn: null, stockSchema: '', stockObject: '',
  stockJoinColumn: '', stockQuantityColumn: '', warehouseColumn: null, warehouseValue: null,
};

function DatabaseSetup() {
  const qc = useQueryClient();
  const { data: sources } = useQuery({ queryKey: ['sources'], queryFn: () => api<SqlSource[]>('/sql/sources') });
  const [selected, setSelected] = useState<number | null>(null);
  const [schema, setSchema] = useState<DbObject[]>([]);
  const [mapping, setMapping] = useState<Mapping>(emptyMapping);
  const [preview, setPreview] = useState<{ items: { externalId: string; name: string; stock: number; price: number }[]; count: number } | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [mappingSaved, setMappingSaved] = useState(false);
  const [stockValidated, setStockValidated] = useState(false);
  const [sample1, setSample1] = useState({ id: '', qty: '' });
  const [sample2, setSample2] = useState({ id: '', qty: '' });
  const { register, handleSubmit, watch } = useForm<Connection>({
    defaultValues: { name: 'Aronium', host: '', database: '', instance: '', integratedSecurity: true, encrypt: true, trustServerCertificate: false, timeoutSeconds: 5 },
  });
  const integrated = watch('integratedSecurity');

  async function guarded(fn: () => Promise<void>) {
    setBusy(true); setStatus('');
    try { await fn(); } catch (e) { setStatus((e as Error).message); } finally { setBusy(false); }
  }
  async function saveConnection(values: Connection, save: boolean) {
    const valid = connectionSchema.parse(values);
    await guarded(async () => {
      const result = await api<{ ok?: boolean; id?: number }>(save ? '/sql/sources' : '/sql/test', 'POST', valid);
      setStatus(save ? 'Connection saved. Discover the schema next.' : 'Connection successful.');
      if (save) { qc.invalidateQueries({ queryKey: ['sources'] }); setSelected(result.id || null); }
    });
  }
  async function discover(id: number) {
    await guarded(async () => {
      const objects = await api<DbObject[]>(`/sql/${id}/schema`);
      setSchema(objects); setSelected(id); setPreview(null);
      setStatus(`${objects.length} tables and views discovered.`);
    });
  }

  const product = schema.find(x => x.schema === mapping.productSchema && x.name === mapping.productObject);
  const stock = schema.find(x => x.schema === mapping.stockSchema && x.name === mapping.stockObject);
  const update = (key: keyof Mapping, value: string) => { setMapping(x => ({ ...x, [key]: value || null })); setMappingSaved(false); setStockValidated(false); };
  const objectSelect = (label: string, kind: 'product' | 'stock') => (
    <label>
      {label}
      <select
        value={kind === 'product' ? `${mapping.productSchema}.${mapping.productObject}` : `${mapping.stockSchema}.${mapping.stockObject}`}
        onChange={e => {
          const o = schema.find(x => `${x.schema}.${x.name}` === e.target.value);
          if (o) setMapping(m => ({ ...m, ...(kind === 'product' ? { productSchema: o.schema, productObject: o.name } : { stockSchema: o.schema, stockObject: o.name }) }));
        }}
      >
        <option value="">Choose a table or view</option>
        {schema.map(x => <option key={`${x.schema}.${x.name}`} value={`${x.schema}.${x.name}`}>{x.schema}.{x.name} ({x.type})</option>)}
      </select>
    </label>
  );
  const columnSelect = (label: string, key: keyof Mapping, object?: DbObject, required = false) => (
    <label>
      {label}
      <select value={mapping[key] || ''} onChange={e => update(key, e.target.value)}>
        <option value="">{required ? 'Choose column' : 'Optional'}</option>
        {object?.columns.map(c => <option key={c.name} value={c.name}>{c.name} · {c.dataType}</option>)}
      </select>
    </label>
  );

  return (
    <div className="db-layout">
      <div className="panel">
        <div className="section-head"><Database size={22} /><h2>Connect SQL Server</h2></div>
        <p>Use a SELECT-only account. Credentials are protected on this Windows computer and never returned by the API.</p>
        <form onSubmit={handleSubmit(x => saveConnection(x, true))}>
          <div className="form-grid">
            <label>Connection name<input {...register('name')} /></label>
            <label>Server host or IP<input {...register('host')} /></label>
            <label>Instance, if used<input {...register('instance')} /></label>
            <label>Port, if used<input type="number" {...register('port', { setValueAs: v => v === '' ? undefined : Number(v) })} /></label>
            <label>Database<input {...register('database')} /></label>
            <label>Timeout, seconds<input type="number" {...register('timeoutSeconds', { valueAsNumber: true })} /></label>
            <label className="check"><input type="checkbox" {...register('integratedSecurity')} /> Windows authentication</label>
            <label className="check"><input type="checkbox" {...register('encrypt')} /> Encrypt connection</label>
            <label className="check"><input type="checkbox" {...register('trustServerCertificate')} /> Trust server certificate</label>
            {!integrated && <>
              <label>SQL username<input {...register('username')} /></label>
              <label>SQL password<input type="password" autoComplete="new-password" {...register('password')} /></label>
            </>}
          </div>
          <div className="row-actions">
            <button type="button" className="button outlined" disabled={busy} onClick={handleSubmit(x => saveConnection(x, false))}>Test connection</button>
            <button className="button brand" disabled={busy}>Test & save</button>
          </div>
        </form>
      </div>
      <div className="panel">
        <h2>Discover and map</h2>
        {!sources?.length && <p>Save a tested connection to start mapping.</p>}
        {sources?.map(source => (
          <div className="source-row" key={source.id}>
            <div><strong>{source.name}</strong><small>{source.host} / {source.database}</small></div>
            <button className="button outlined" disabled={busy} onClick={() => discover(source.id)}>Discover schema</button>
          </div>
        ))}
        {selected !== null && schema.length > 0 && <>
          <div className="form-grid">
            {objectSelect('Product source', 'product')}
            {objectSelect('Stock source or view', 'stock')}
            {columnSelect('Product ID', 'idColumn', product, true)}
            {columnSelect('Product name', 'nameColumn', product, true)}
            {columnSelect('SKU', 'skuColumn', product)}
            {columnSelect('Barcode', 'barcodeColumn', product)}
            {columnSelect('Category', 'categoryColumn', product)}
            {columnSelect('Selling price', 'priceColumn', product)}
            {columnSelect('Active status', 'activeColumn', product)}
            {columnSelect('Colour', 'colorColumn', product)}
            {columnSelect('Size', 'sizeColumn', product)}
            {columnSelect('Stock product ID', 'stockJoinColumn', stock, true)}
            {columnSelect('Available quantity', 'stockQuantityColumn', stock, true)}
            {columnSelect('Warehouse', 'warehouseColumn', stock)}
            <label>Warehouse value<input value={mapping.warehouseValue || ''} onChange={e => update('warehouseValue', e.target.value)} /></label>
          </div>
          <p className="muted">The quantity column is summed per product. If Aronium stores movements with complex stock logic, map a verified read-only stock view.</p>
          <div className="row-actions">
            <button className="button outlined" disabled={busy} onClick={() => guarded(async () => { const data = await api<typeof preview>(`/sql/${selected}/preview`, 'POST', mapping); setPreview(data); setStatus(`${data?.count} sample products read.`); })}>Preview products</button>
            <button className="button dark" disabled={busy || !preview?.count} onClick={() => guarded(async () => { await api(`/sql/${selected}/mapping`, 'POST', mapping); setMappingSaved(true); setStockValidated(false); setStatus('Mapping saved. Enter two known stock examples before activation.'); })}>Save mapping</button>
            <button className="button brand" disabled={busy || !stockValidated} onClick={() => guarded(async () => { await api(`/sql/${selected}/activate`, 'POST'); qc.invalidateQueries(); setStatus('Live inventory active. Demo products remain separate.'); })}>Activate live mode</button>
          </div>
          {mappingSaved && (
            <div>
              <h3>Verify known stock examples</h3>
              <p className="muted">Read two actual product IDs and quantities from the client POS, then compare them with the mapped stock calculation.</p>
              <div className="form-grid">
                <label>Product ID 1<input value={sample1.id} onChange={e => setSample1({ ...sample1, id: e.target.value })} /></label>
                <label>Expected stock 1<input type="number" min="0" value={sample1.qty} onChange={e => setSample1({ ...sample1, qty: e.target.value })} /></label>
                <label>Product ID 2<input value={sample2.id} onChange={e => setSample2({ ...sample2, id: e.target.value })} /></label>
                <label>Expected stock 2<input type="number" min="0" value={sample2.qty} onChange={e => setSample2({ ...sample2, qty: e.target.value })} /></label>
              </div>
              <button className="button outlined" disabled={busy || !sample1.id || !sample2.id || !sample1.qty || !sample2.qty} onClick={() => guarded(async () => { await api(`/sql/${selected}/validate-stock`, 'POST', { samples: [{ externalId: sample1.id, expectedStock: Number(sample1.qty) }, { externalId: sample2.id, expectedStock: Number(sample2.qty) }] }); setStockValidated(true); setStatus('Stock samples match. Live mode can now be activated.'); })}>Validate stock</button>
            </div>
          )}
          {preview && (
            <div className="preview-table">
              <table>
                <thead><tr><th>Product</th><th>ID</th><th>Stock</th><th>Price</th></tr></thead>
                <tbody>{preview.items.slice(0, 20).map(x => <tr key={x.externalId}><td>{x.name}</td><td>{x.externalId}</td><td>{x.stock}</td><td>{x.price}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </>}
        {status && <div className="notice">{status}</div>}
      </div>
      <div className="panel">
        <h2>Data source mode</h2>
        <p>Demo data and client inventory use separate source namespaces. Switching modes never merges them.</p>
        <button className="button outlined" onClick={() => guarded(async () => { await api('/mode/demo', 'POST'); qc.invalidateQueries(); setStatus('Demo mode active.'); })}>Switch to demo mode</button>
      </div>
    </div>
  );
}

function Tv() {
  const { data: manifest, refetch } = useQuery({ queryKey: ['manifest'], queryFn: () => api<Manifest>('/manifest'), refetchInterval: 5000 });
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.addEventListener('refresh', () => refetch());
    const timer = setInterval(() => setSlide(s => s + 1), 12000);
    return () => { es.close(); clearInterval(timer); };
  }, [refetch]);

  const s = manifest?.settings;
  const products = manifest?.products || [];
  const mode = s?.template === 'auto' ? ['grid', 'spotlight', 'collection', 'grid', 'new'][slide % 5] : s?.template;
  const spotlight = mode === 'new' ? products.find(p => p.is_new || p.restocked_at) || products[0] : products.find(p => p.featured) || products[0];
  const group = mode === 'collection' ? products.filter(p => p.category === products[0]?.category) : products;
  const shown = (group.length >= 3 ? group : products).slice(0, 6);
  const fallback = !manifest?.fresh || products.length === 0;
  const isDark = !fallback && (mode === 'spotlight' || mode === 'new');

  useEffect(() => {
    for (const p of products) {
      if (p.image) { const img = new Image(); img.src = p.image; }
    }
  }, [products]);

  if (fallback) {
    return (
      <div className="tv">
        <div className="tv-fallback-shell">
          <div className="tv-fallback-top">
            <img className="tv-fallback-logo" src="/brand/cmd-logo-light.png" alt={s?.storeName || STORE_NAME} />
            <div className="tv-fallback-sub">Discover more styles in store</div>
          </div>
          <div className="tv-fallback-bottom">
            <div className="tv-follow-pill">Follow Us On</div>
            <div className="tv-fallback-numbers">
              {WHATSAPP_NUMBERS.map(n => (
                <div className="tv-fallback-num" key={n}>
                  <WhatsAppIcon size={22} />
                  <span>{n}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={'tv ' + (isDark ? 'tv-dark' : '')}>
      <header>
        <img
          className="tv-logo"
          src={isDark ? '/brand/cmd-logo-dark.png' : '/brand/cmd-logo-light.png'}
          alt={s?.storeName || STORE_NAME}
        />
        <span className="tv-header-tag">
          <span className="tv-dot" aria-hidden="true" />
          {mode === 'spotlight' ? 'FEATURED STYLE' : mode === 'new' ? 'NEW ARRIVAL' : mode === 'collection' ? 'COLLECTION EDIT' : 'AVAILABLE NOW'}
        </span>
      </header>

      <AnimatePresence mode="wait">
        <motion.main
          key={`${mode}-${slide}-${products.map(p => p.id).join(',')}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45 }}
        >
          {mode === 'spotlight' || mode === 'new' ? (
            <div className="tv-spot">
              <img src={spotlight.image || ''} alt={spotlight.name} />
              <div>
                <div className="tv-label">{mode === 'new' ? 'JUST ARRIVED' : 'IN THE SPOTLIGHT'}</div>
                <h1>{spotlight.name}</h1>
                <div className="tv-price">{money(spotlight.price_cents, s!.currency)}</div>
                <div className="tv-meta">{spotlight.sku}<br />{spotlight.sizes.join(' · ')}</div>
              </div>
            </div>
          ) : (
            <>
              <div className="tv-heading-row">
                <div>
                  <div className="tv-label">{mode === 'collection' ? 'THE EDIT' : 'THE CURRENT LINEUP'}</div>
                  <h1 className="tv-title">{mode === 'collection' ? shown[0]?.category : 'Available now'}</h1>
                </div>
              </div>
              <div className="tv-grid">
                {shown.map(p => (
                  <article key={p.id}>
                    <img src={p.image || ''} alt={p.name} />
                    <div>
                      <h2>{p.name}</h2>
                      <strong>{money(p.price_cents, s!.currency)}</strong>
                      <small>{p.sku} · {p.sizes.join(' / ')}</small>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </motion.main>
      </AnimatePresence>

      <footer className="tv-footer">
        <div className="tv-footer-brand">
          <span className="tv-footer-pill">WhatsApp</span>
          <span>{s?.storeName || STORE_NAME}</span>
        </div>
        <div className="tv-footer-contacts">
          {WHATSAPP_NUMBERS.map(n => (
            <span className="tv-footer-contact" key={n}>
              <WhatsAppIcon size={12} />
              {n}
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
