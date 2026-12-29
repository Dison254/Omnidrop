'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { Img, money0 } from '@/components/ui';
import { adminApi, catalogApi } from '@/lib/api';
import { kesToMinor } from '@/lib/format';
import { useApp } from '@/lib/store';

const CATS = [
  { key: 'Laptops', icon: 'laptop', fields: ['Processor', 'Memory (RAM)', 'Storage', 'Display'] },
  { key: 'Audio', icon: 'headphones', fields: ['Driver Size', 'Noise Cancelling', 'Battery Life', 'Connectivity'] },
  { key: 'Smartphones', icon: 'phone', fields: ['Chipset', 'RAM / Storage', 'Display', 'Camera'] },
  { key: 'Power & GaN', icon: 'plug', fields: ['Max Output', 'Ports', 'Capacity', 'Fast Charge Protocol'] },
  { key: 'Keyboards', icon: 'keyboard', fields: ['Layout', 'Switches', 'Connectivity', 'Backlight'] },
];

export default function AddProductPage() {
  const router = useRouter();
  const { apiOnline, authUser, refreshFromApi, toast } = useApp();

  const [cat, setCat] = useState(CATS[0].key);
  const [dbCategories, setDbCategories] = useState<{ id: string; name: string }[]>([]);
  const [brandName, setBrandName] = useState('');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [stock, setStock] = useState('1');
  const [lowThreshold, setLowThreshold] = useState('3');
  const [colour, setColour] = useState('');
  const [warrantyDays, setWarrantyDays] = useState('365');
  const [returnDays, setReturnDays] = useState('7');
  const [status, setStatus] = useState<'published' | 'draft'>('published');
  const [tagline, setTagline] = useState('');
  const [desc, setDesc] = useState('');

  const [gallery, setGallery] = useState<string[]>([]);
  const [newImgUrl, setNewImgUrl] = useState('');

  const [specs, setSpecs] = useState<Record<string, string>>({});
  const [customSpecs, setCustomSpecs] = useState<{ k: string; v: string }[]>([]);
  const [newSpecK, setNewSpecK] = useState('');
  const [newSpecV, setNewSpecV] = useState('');
  const [previewTab, setPreviewTab] = useState<'card' | 'page'>('card');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!apiOnline) return;
    catalogApi
      .listCategories()
      .then((list) => {
        if (Array.isArray(list)) setDbCategories(list);
      })
      .catch(() => null);
  }, [apiOnline]);

  const activeCat = CATS.find((c) => c.key === cat) || CATS[0];
  const isAdmin = authUser?.role === 'admin';

  const addImageUrl = () => {
    const trimmed = newImgUrl.trim();
    if (!trimmed) return;
    setGallery((g) => [...g, trimmed]);
    setNewImgUrl('');
  };

  const removeImg = (idx: number) => {
    setGallery((g) => g.filter((_, i) => i !== idx));
  };

  const addCustomSpec = () => {
    if (!newSpecK.trim() || !newSpecV.trim()) return;
    setCustomSpecs((list) => [...list, { k: newSpecK.trim(), v: newSpecV.trim() }]);
    setNewSpecK('');
    setNewSpecV('');
  };

  const publish = async () => {
    setError(null);
    if (!name.trim()) return setError('Product name is required.');
    if (!sku.trim()) return setError('SKU code is required.');
    const priceKES = Number(price);
    if (!Number.isFinite(priceKES) || priceKES < 0 || price === '') {
      return setError('Enter a valid price in KES.');
    }
    if (!apiOnline) {
      return setError('Backend API is offline. Start the Go server before publishing real products.');
    }
    if (!isAdmin) {
      return setError('Sign in as an Admin account to publish real products.');
    }

    const mergedSpecs: Record<string, string> = {};
    if (tagline.trim()) mergedSpecs.Tagline = tagline.trim();
    activeCat.fields.forEach((f) => {
      if (specs[f]?.trim()) mergedSpecs[f] = specs[f].trim();
    });
    customSpecs.forEach(({ k, v }) => {
      if (k.trim() && v.trim()) mergedSpecs[k.trim()] = v.trim();
    });

    const attrs: Record<string, string> = {};
    if (colour.trim()) attrs.colour = colour.trim();

    const matchedCat = dbCategories.find(
      (c) => c.name.toLowerCase() === cat.toLowerCase(),
    );

    setBusy(true);
    try {
      const created = await adminApi.createProduct({
        category_id: matchedCat?.id,
        category_name: matchedCat ? undefined : cat,
        brand_name: brandName.trim() || undefined,
        name: name.trim(),
        description: desc.trim() || tagline.trim(),
        specifications: mergedSpecs,
        warranty_period_days: Number(warrantyDays) || 365,
        return_period_days: Number(returnDays) || 7,
        status,
        image_urls: gallery,
        variant: {
          sku: sku.trim(),
          attributes: attrs,
          price: kesToMinor(priceKES),
          cost_price: costPrice ? kesToMinor(Number(costPrice)) : 0,
          stock_quantity: Math.max(0, Number(stock) || 0),
          low_stock_threshold: Math.max(0, Number(lowThreshold) || 3),
        },
      });
      toast(`Published "${name.trim()}" (${created.slug})`);
      await refreshFromApi();
      router.push('/admin/inventory');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish product');
    } finally {
      setBusy(false);
    }
  };

  const priceNum = Number(price) || 0;

  return (
    <>
      <div className="adm-page-head">
        <div>
          <Link href="/admin/inventory" className="back" style={{ marginBottom: 6 }}>
            <Icon name="back" /> Back to Inventory
          </Link>
          <h1>Add New Product</h1>
          <p>Publish real products directly to your Go backend &amp; PostgreSQL catalogue.</p>
        </div>
        <button type="button" className="btn" onClick={publish} disabled={busy}>
          <Icon name="check" size={16} /> {busy ? 'Publishing…' : 'Publish to Catalog'}
        </button>
      </div>

      {!isAdmin && (
        <div className="card panel" style={{ borderColor: '#D97706', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 13 }}>
            <b>Admin sign-in required:</b> Sign in with your Admin account to save real products to PostgreSQL.
          </span>
          <Link href="/auth" className="btn sm">Sign In</Link>
        </div>
      )}

      {error && (
        <div className="card panel" style={{ borderColor: 'var(--danger)', color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
          {error}
        </div>
      )}

      <div className="np-layout">
        <div className="np-cards">
          {/* 1. Product Category */}
          <section className="np-card">
            <div className="np-card-head">
              <h3>1. Product Category</h3>
              <small className="muted">Auto-created in DB if new</small>
            </div>
            <div className="browse-chips" style={{ marginBottom: 0 }}>
              {CATS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`b-chip${cat === c.key ? ' on' : ''}`}
                  onClick={() => setCat(c.key)}
                >
                  <Icon name={c.icon} /> {c.key}
                </button>
              ))}
            </div>
          </section>

          {/* 2. Core Listing Info */}
          <section className="np-card">
            <div className="np-card-head">
              <h3>2. Core Listing Info</h3>
              <select
                className="filter-select"
                style={{ width: 'auto' }}
                value={status}
                onChange={(e) => setStatus(e.target.value as 'published' | 'draft')}
              >
                <option value="published">Published (Live)</option>
                <option value="draft">Draft (Hidden)</option>
              </select>
            </div>
            <div className="np-grid-2">
              <div className="np-field">
                <label htmlFor="np-name">Product Name *</label>
                <input id="np-name" className="filter-input" placeholder="e.g. Samsung Galaxy A55" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="np-field">
                <label htmlFor="np-brand">Brand</label>
                <input id="np-brand" className="filter-input" placeholder="e.g. Samsung, Apple, HP" value={brandName} onChange={(e) => setBrandName(e.target.value)} />
              </div>
            </div>
            <div className="np-grid-3">
              <div className="np-field">
                <label htmlFor="np-sku">SKU Code *</label>
                <input id="np-sku" className="filter-input" placeholder="e.g. SKU-A55-BLK" value={sku} onChange={(e) => setSku(e.target.value)} />
              </div>
              <div className="np-field">
                <label htmlFor="np-price">Selling Price (KES) *</label>
                <input id="np-price" type="number" min={0} className="filter-input" placeholder="35000" value={price} onChange={(e) => setPrice(e.target.value)} />
              </div>
              <div className="np-field">
                <label htmlFor="np-cost">Cost Price (KES)</label>
                <input id="np-cost" type="number" min={0} className="filter-input" placeholder="28000" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} />
              </div>
            </div>
            <div className="np-grid-3">
              <div className="np-field">
                <label htmlFor="np-stock">Opening Stock *</label>
                <input id="np-stock" type="number" min={0} className="filter-input" value={stock} onChange={(e) => setStock(e.target.value)} />
              </div>
              <div className="np-field">
                <label htmlFor="np-thr">Low Stock Alert At</label>
                <input id="np-thr" type="number" min={0} className="filter-input" value={lowThreshold} onChange={(e) => setLowThreshold(e.target.value)} />
              </div>
              <div className="np-field">
                <label htmlFor="np-colour">Colour / Variant</label>
                <input id="np-colour" className="filter-input" placeholder="e.g. Black" value={colour} onChange={(e) => setColour(e.target.value)} />
              </div>
            </div>
            <div className="np-field">
              <label htmlFor="np-tag">Storefront Tagline</label>
              <input id="np-tag" className="filter-input" placeholder="Short highlight shown on product card" value={tagline} onChange={(e) => setTagline(e.target.value)} />
            </div>
            <div className="np-field">
              <label htmlFor="np-desc">Detailed Product Description</label>
              <textarea id="np-desc" className="np-textarea" placeholder="Describe the device, features, and warranty coverage..." value={desc} onChange={(e) => setDesc(e.target.value)} />
            </div>
            <div className="np-grid-2">
              <div className="np-field">
                <label htmlFor="np-war">Warranty (days)</label>
                <input id="np-war" type="number" min={0} className="filter-input" value={warrantyDays} onChange={(e) => setWarrantyDays(e.target.value)} />
              </div>
              <div className="np-field">
                <label htmlFor="np-ret">Return Window (days)</label>
                <input id="np-ret" type="number" min={0} className="filter-input" value={returnDays} onChange={(e) => setReturnDays(e.target.value)} />
              </div>
            </div>
          </section>

          {/* 3. Product Gallery */}
          <section className="np-card">
            <div className="np-card-head">
              <h3>3. Product Gallery (Image URLs)</h3>
              <small className="muted">{gallery.length} image{gallery.length === 1 ? '' : 's'}</small>
            </div>
            {gallery.length > 0 && (
              <div className="np-gal-grid">
                {gallery.map((url, i) => (
                  <div className="np-thumb" key={`${url}-${i}`}>
                    <div className="imgbox"><Img src={url} alt={`Image ${i + 1}`} /></div>
                    <div className="np-thumb-foot">
                      <span>Image {i + 1}</span>
                      <button type="button" onClick={() => removeImg(i)} aria-label="Remove image">×</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <input
                className="filter-input"
                placeholder="Paste image URL (https://... or Supabase Storage URL)"
                value={newImgUrl}
                onChange={(e) => setNewImgUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addImageUrl())}
              />
              <button type="button" className="stock-btn warn" onClick={addImageUrl}>+ Add Image</button>
            </div>
          </section>

          {/* 4. Dynamic Category Specifications */}
          <section className="np-card">
            <div className="np-card-head">
              <h3>4. {cat} Specifications</h3>
              <span className="st-soft active">Category Fields</span>
            </div>
            <div className="np-grid-2">
              {activeCat.fields.map((field) => (
                <div className="np-field" key={field}>
                  <label>{field}</label>
                  <input
                    className="filter-input"
                    value={specs[field] || ''}
                    placeholder={`Enter ${field}`}
                    onChange={(e) => setSpecs((s) => ({ ...s, [field]: e.target.value }))}
                  />
                </div>
              ))}
            </div>

            <div className="np-field">
              <label>Custom Specifications ({customSpecs.length} added)</label>
              <div style={{ display: 'grid', gap: 6 }}>
                {customSpecs.map((cs, i) => (
                  <div className="np-spec-tag" key={`${cs.k}-${i}`}>
                    <span><b>{cs.k}:</b> {cs.v}</span>
                    <button type="button" onClick={() => setCustomSpecs((l) => l.filter((_, idx) => idx !== i))}>×</button>
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginTop: 4 }}>
                <input className="filter-input" placeholder="Spec name (e.g. Weight)" value={newSpecK} onChange={(e) => setNewSpecK(e.target.value)} />
                <input className="filter-input" placeholder="Value (e.g. 1.55 kg)" value={newSpecV} onChange={(e) => setNewSpecV(e.target.value)} />
                <button type="button" className="stock-btn warn" onClick={addCustomSpec}>+ Add</button>
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Live Customer Preview */}
        <aside className="np-card np-preview">
          <div className="np-card-head">
            <h3 style={{ fontSize: 13 }}>View as Customer</h3>
            <div className="np-preview-toggle">
              <button type="button" className={previewTab === 'card' ? 'on' : ''} onClick={() => setPreviewTab('card')}>
                Catalog Card
              </button>
              <button type="button" className={previewTab === 'page' ? 'on' : ''} onClick={() => setPreviewTab('page')}>
                Product Page
              </button>
            </div>
          </div>

          <article className="card pcard">
            <div className="imgbox">
              <Img src={gallery[0] || ''} alt={name || 'Preview'} />
              <span className="badge">{status === 'published' ? 'Chuka Free Delivery' : 'Draft'}</span>
            </div>
            <div className="pcard-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                <span className="muted">{brandName || cat}</span>
                <span className="green" style={{ fontWeight: 700 }}>{stock || 0} in stock</span>
              </div>
              <h4>{name || 'Product Name'}</h4>
              <p className="sub">{tagline || sku || 'Short product tagline'}</p>
              {previewTab === 'page' && desc && (
                <p className="muted" style={{ fontSize: 12, lineHeight: 1.5, marginTop: 8 }}>{desc}</p>
              )}
              <div className="foot">
                <span className="price">{money0(priceNum)}</span>
                <button type="button" className="btn sm">
                  <Icon name="bag" size={13} /> Add to Bag
                </button>
              </div>
            </div>
          </article>
        </aside>
      </div>
    </>
  );
}
