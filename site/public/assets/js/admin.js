import { CATEGORIES, $, $$, esc, money, toast, productUrl, fallbackImg, closeDialog, openDialog } from './common.js';

const fmtNum = (n) => (n === null || n === undefined || n === '' ? '' : Number(n).toLocaleString('uk-UA').replace(/\u00a0/g, ' '));

// ---------- API з CSRF-заголовком ----------
async function api(path, { method = 'GET', body, raw, type } = {}) {
  const headers = { 'x-requested-with': 'voltmarket' };
  if (body) headers['content-type'] = 'application/json';
  if (raw) headers['content-type'] = type;
  const res = await fetch(path, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined), credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/admin/login') { showLogin(); throw new Error('Сесія завершилась — увійдіть знову'); }
  if (!res.ok) throw new Error(data.error || `Помилка ${res.status}`);
  return data;
}

let products = [];
const catName = (id) => CATEGORIES.find((c) => c.id === id)?.name || id;

// ---------- Вхід ----------
let reopenEditor = false;
function showLogin(msg) {
  // Якщо сесія скінчилась під час редагування — зберігаємо введене і повертаємо редактор після входу
  const ed = document.getElementById('editor');
  if (ed && ed.open) { reopenEditor = true; ed.close(); msg = msg || 'Сесія завершилась. Увійдіть — редактор відкриється з вашими змінами.'; }
  $('#app').hidden = true;
  $('#login').hidden = false;
  if (msg) $('.js-login .form-error').textContent = msg;
  setTimeout(() => $('#pwd').focus(), 30);
}
$('.js-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('.js-login .form-error');
  const btn = e.target.querySelector('button');
  btn.disabled = true; err.textContent = '';
  try {
    await api('/api/admin/login', { method: 'POST', body: { password: $('#pwd').value } });
    $('#pwd').value = '';
    await start();
    if (reopenEditor) { reopenEditor = false; editor.showModal(); }
  } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
});
$('.js-logout').addEventListener('click', async () => { await api('/api/admin/logout', { method: 'POST' }).catch(() => {}); showLogin(); });

// ---------- Вкладки ----------
function setTab(tab) {
  $$('.tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
  history.replaceState(null, '', `#${tab}`);
  if (tab === 'inbox') loadInbox();
  if (tab === 'settings') loadSettings();
}
$$('.tabs [data-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

// ---------- Товари ----------
async function loadProducts() {
  products = (await api('/api/admin/products')).products;
  renderRows();
  $('#brands').innerHTML = [...new Set(products.map((p) => p.brand).filter(Boolean))].map((b) => `<option value="${esc(b)}">`).join('');
}

function renderRows() {
  const q = $('.js-filter').value.trim().toLowerCase();
  const list = products.filter((p) => !q || `${p.name} ${p.brand}`.toLowerCase().includes(q));
  $('.js-rows').innerHTML = list.length ? list.map((p) => `
    <tr data-id="${p.id}" class="${p.visible ? '' : 'is-hidden'}">
      <td><img src="${esc(p.images[0] || fallbackImg)}" alt="" loading="lazy"></td>
      <td><a href="#" class="name js-edit">${esc(p.name)}</a><span class="sub">${esc(catName(p.category))}${p.brand ? ' · ' + esc(p.brand) : ''}${p.is_hit ? ' · Хіт' : ''}</span></td>
      <td><input class="input js-inline" data-field="price" inputmode="numeric" value="${fmtNum(p.price)}" aria-label="Ціна ${esc(p.name)}"></td>
      <td><input class="input js-inline" data-field="old_price" inputmode="numeric" value="${fmtNum(p.old_price)}" placeholder="—" aria-label="Стара ціна ${esc(p.name)}"></td>
      <td><label class="switch" title="Є в наявності"><input type="checkbox" class="js-toggle" data-field="in_stock" ${p.in_stock ? 'checked' : ''} aria-label="Наявність ${esc(p.name)}"><span></span></label></td>
      <td><label class="switch" title="Показувати на сайті"><input type="checkbox" class="js-toggle" data-field="visible" ${p.visible ? 'checked' : ''} aria-label="Показувати ${esc(p.name)}"><span></span></label></td>
      <td><button class="icon-btn js-edit" style="color:var(--muted)" aria-label="Редагувати ${esc(p.name)}"><svg class="icon" aria-hidden="true"><use href="/assets/img/icons.svg#chevron"/></svg></button></td>
    </tr>`).join('') : `<tr><td colspan="7" style="text-align:center;padding:40px;color:var(--muted)">${q ? 'Нічого не знайдено' : 'Товарів ще немає — натисніть «Додати товар»'}</td></tr>`;
}

async function patch(id, fields, input) {
  input?.classList.add('is-saving');
  input?.removeAttribute('aria-invalid');
  try {
    const { product } = await api(`/api/admin/products/${id}`, { method: 'PUT', body: fields });
    const i = products.findIndex((p) => p.id === id);
    products[i] = product;
    if (input) {
      if (input.classList.contains('js-inline')) {
        input.value = fmtNum(product[input.dataset.field]);
        // якщо змінилась ціна — оновити й стару (могла бути скинута)
        const old = input.closest('tr')?.querySelector('[data-field=old_price]');
        if (old && old !== input) old.value = fmtNum(product.old_price);
      }
      input.classList.add('is-saved');
      setTimeout(() => input.classList.remove('is-saved'), 1600);
    }
    return product;
  } catch (e) {
    toast(e.message, 'error');
    if (input && input.classList.contains('js-inline')) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
    else renderRows();
    return null;
  } finally {
    input?.classList.remove('is-saving');
  }
}

$('.js-rows').addEventListener('change', (e) => {
  const t = e.target;
  const id = Number(t.closest('tr').dataset.id);
  if (t.classList.contains('js-inline')) {
    const p = products.find((x) => x.id === id);
    const value = t.value.replace(/[\s\u00a0]/g, '');
    if (String(p[t.dataset.field] ?? '') === value) { t.value = fmtNum(p[t.dataset.field]); t.removeAttribute('aria-invalid'); return; }
    patch(id, { [t.dataset.field]: value }, t).then((np) => {
      if (np && t.dataset.field === 'old_price' && /^\d+$/.test(value) && !np.old_price) toast('Стара ціна має бути більшою за поточну — знижку прибрано', 'error');
    });
  }
  if (t.classList.contains('js-toggle')) {
    patch(id, { [t.dataset.field]: t.checked }, t).then((np) => { if (np) t.closest('tr').classList.toggle('is-hidden', !np.visible); });
  }
});
$('.js-rows').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('js-inline')) e.target.blur(); });
$('.js-rows').addEventListener('click', (e) => {
  const edit = e.target.closest('.js-edit');
  if (!edit) return;
  e.preventDefault();
  openEditor(products.find((p) => p.id === Number(edit.closest('tr').dataset.id)));
});
$('.js-filter').addEventListener('input', renderRows);
$('.js-new').addEventListener('click', () => openEditor(null));

// ---------- Редактор ----------
const editor = $('#editor');
const form = $('.js-editor');
let editing = null;
let images = [];
$('#e-category').innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
let dirty = false;
form.addEventListener('input', () => { dirty = true; });
function tryCloseEditor() {
  if (dirty && !confirm('Є незбережені зміни. Закрити без збереження?')) return;
  dirty = false;
  closeDialog(editor);
}
editor.addEventListener('click', (e) => { if (e.target === editor) tryCloseEditor(); });
editor.addEventListener('cancel', (e) => { e.preventDefault(); tryCloseEditor(); });
$('[data-close]', editor).addEventListener('click', tryCloseEditor);

// Попередній перегляд ціни/знижки
function updatePricePreview() {
  const n = (v) => Number(String(v).replace(/[\s\u00a0]/g, '')) || 0;
  const price = n($('#e-price').value);
  const old = n($('#e-old').value);
  const el = $('.js-price-preview');
  if (!price) { el.innerHTML = ''; return; }
  el.innerHTML = old > price
    ? `На сайті: <s>${money(old)}</s> <b style="color:var(--sale)">${money(price)}</b> <span class="tag tag--sale">−${Math.round((1 - price / old) * 100)}%</span>`
    : `На сайті: <b>${money(price)}</b>${old ? ' <span class="muted">— стара ціна має бути більшою, інакше знижка не показується</span>' : ''}`;
}
$('#e-price').addEventListener('input', updatePricePreview);
$('#e-old').addEventListener('input', updatePricePreview);

function specRow([k, v] = ['', '']) {
  return `<div class="spec-row"><input class="input" placeholder="Назва, напр. Ресурс" value="${esc(k)}" aria-label="Назва характеристики"><input class="input" placeholder="Значення, напр. 3000 циклів" value="${esc(v)}" aria-label="Значення"><button type="button" aria-label="Видалити рядок">✕</button></div>`;
}
$('.js-specs').addEventListener('click', (e) => { if (e.target.closest('button')) { e.target.closest('.spec-row').remove(); dirty = true; } });
$('.js-add-spec').addEventListener('click', () => { $('.js-specs').insertAdjacentHTML('beforeend', specRow()); $('.js-specs .spec-row:last-child input').focus(); });

let uploading = 0;
function renderImages() {
  const box = $('.js-images');
  $$('figure', box).forEach((f) => f.remove());
  const html = images.map((src, i) => `
    <figure>${i === 0 ? '<span class="main-label">Головне</span>' : ''}<img src="${esc(src)}" alt="">
      <div class="img-actions">
        ${i > 0 ? `<button type="button" data-main="${i}" aria-label="Зробити головним" title="Зробити головним">★</button>` : '<span></span>'}
        <button type="button" data-remove="${i}" aria-label="Видалити фото" title="Видалити">✕</button>
      </div></figure>`).join('') + Array.from({ length: uploading }, () => '<figure class="is-loading" aria-label="Завантаження"><span class="spinner"></span></figure>').join('');
  $('.upload', box).insertAdjacentHTML('beforebegin', html);
  box.classList.toggle('has-images', images.length + uploading > 0);
}
$('.js-images').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.remove) images.splice(Number(b.dataset.remove), 1);
  if (b.dataset.main) { const [img] = images.splice(Number(b.dataset.main), 1); images.unshift(img); }
  dirty = true;
  renderImages();
});

function openEditor(p) {
  editing = p;
  form.reset();
  $('.form-error', form).textContent = '';
  $('#editor-title').textContent = p ? 'Редагування товару' : 'Новий товар';
  const v = p || { category: 'stations', in_stock: true, visible: true, is_hit: false, sort: 100, specs: [], images: [] };
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') el.checked = Boolean(v[el.name]);
    else el.value = v[el.name] ?? '';
  }
  images = [...(v.images || [])];
  renderImages();
  $('.js-specs').innerHTML = (v.specs || []).map(specRow).join('') || specRow();
  $('.js-delete').hidden = !p;
  const view = $('.js-view');
  view.hidden = !p;
  if (p) view.href = productUrl(p);
  dirty = false;
  updatePricePreview();
  $$('.js-count').forEach(updateCount);
  openDialog(editor);
  editor.querySelector('.drawer__body').scrollTop = 0;
  if (!p) setTimeout(() => $('#e-name').focus(), 50);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('.form-error', form);
  const data = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    data[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim();
  }
  if (!data.name) { err.textContent = 'Вкажіть назву'; $('#e-name').focus(); return; }
  if (!/^\d[\d\s\u00a0]*$/.test(data.price)) { err.textContent = 'Вкажіть ціну цілим числом, напр. 37999'; $('#e-price').focus(); return; }
  data.price = data.price.replace(/[\s\u00a0]/g, '');
  data.old_price = data.old_price.replace(/[\s\u00a0]/g, '');
  if (!data.slug) delete data.slug;
  data.images = images;
  data.specs = $$('.js-specs .spec-row').map((r) => $$('input', r).map((i) => i.value.trim())).filter(([k, val]) => k && val);
  const btn = form.querySelector('[type=submit]');
  btn.disabled = true; err.textContent = '';
  try {
    if (editing) await api(`/api/admin/products/${editing.id}`, { method: 'PUT', body: data });
    else await api('/api/admin/products', { method: 'POST', body: data });
    dirty = false;
    closeDialog(editor);
    toast(editing ? 'Збережено' : 'Товар додано');
    loadProducts();
  } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
});

$('.js-delete').addEventListener('click', async () => {
  if (!editing || !confirm(`Видалити «${editing.name}»? Цю дію не можна скасувати. Щоб тимчасово сховати товар, вимкніть «Показувати на сайті».`)) return;
  try {
    await api(`/api/admin/products/${editing.id}`, { method: 'DELETE' });
    dirty = false;
    closeDialog(editor);
    toast('Товар видалено');
    loadProducts();
  } catch (ex) { toast(ex.message, 'error'); }
});

// ---------- Завантаження фото (стиснення в браузері) ----------
async function compress(file, maxSide = 1600) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error(`Не вдалося прочитати «${file.name}»`);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  for (const [type, q] of [['image/webp', 0.82], ['image/jpeg', 0.84], ['image/jpeg', 0.7]]) {
    const blob = await new Promise((r) => canvas.toBlob(r, type, q));
    if (blob && blob.type === type && blob.size < 1.7 * 1024 * 1024) return blob;
  }
  throw new Error(`«${file.name}» завелике навіть після стиснення`);
}
async function uploadFiles(files) {
  const label = $('.js-upload-label');
  const all = [...files];
  const notImages = all.filter((f) => !f.type.startsWith('image/'));
  if (notImages.length) toast(`Пропущено (не зображення): ${notImages.map((f) => f.name).join(', ')}`, 'error');
  const imgs = all.filter((f) => f.type.startsWith('image/'));
  const list = imgs.slice(0, Math.max(0, 12 - images.length));
  if (imgs.length > list.length) toast(`Максимум 12 фото на товар — завантажено ${list.length} з ${imgs.length}`, 'error');
  const initial = label.innerHTML;
  uploading = list.length;
  renderImages();
  for (const [i, f] of list.entries()) {
    label.textContent = `Завантаження ${i + 1} з ${list.length}…`;
    try {
      const blob = await compress(f, 1600);
      const { url, id } = await api('/api/admin/upload', { method: 'POST', raw: blob, type: blob.type });
      // мініатюра 480 px для карток каталогу — сторінки вантажаться швидше
      const thumb = await compress(f, 480);
      await fetch('/api/admin/upload', { method: 'POST', headers: { 'x-requested-with': 'voltmarket', 'content-type': thumb.type, 'x-thumb-of': id }, body: thumb, credentials: 'same-origin' }).catch(() => {});
      images.push(url);
      dirty = true;
    } catch (e) { toast(e.message, 'error'); }
    uploading--;
    renderImages();
  }
  uploading = 0;
  renderImages();
  label.innerHTML = initial;
}
const uploadInput = $('.js-upload');
uploadInput.addEventListener('change', () => { uploadFiles(uploadInput.files); uploadInput.value = ''; });
const drop = $('.upload');
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); uploadInput.click(); } });
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-drag'); });
drop.addEventListener('dragleave', () => drop.classList.remove('is-drag'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-drag'); uploadFiles(e.dataTransfer.files); });

// ---------- CSV ----------
const CSV_COLS = ['slug', 'name', 'brand', 'category', 'price', 'old_price', 'in_stock', 'visible', 'capacity_wh', 'power_w', 'battery', 'weight_kg', 'short', 'sku', 'gtin'];
$('.js-export').addEventListener('click', () => {
  const cell = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [CSV_COLS.join(';'), ...products.map((p) => CSV_COLS.map((c) => cell(typeof p[c] === 'boolean' ? Number(p[c]) : p[c])).join(';'))];
  const blob = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `voltmarket-products-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

const CSV_ALIASES = {
  'назва': 'name', 'товар': 'name', 'адреса': 'slug', 'бренд': 'brand', 'категорія': 'category', 'ціна': 'price',
  'стара ціна': 'old_price', 'наявність': 'in_stock', 'в наявності': 'in_stock', 'на сайті': 'visible', 'показувати': 'visible',
  'ємність': 'capacity_wh', 'ємність, вт·год': 'capacity_wh', 'потужність': 'power_w', 'потужність, вт': 'power_w',
  'батарея': 'battery', 'тип батареї': 'battery', 'вага': 'weight_kg', 'вага, кг': 'weight_kg', 'короткий опис': 'short',
};
// Excel в українській локалі зберігає CSV у Windows-1251 — розпізнаємо кодування
async function readCsvFile(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1251').decode(buf); }
}
function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const d = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === d) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((h) => CSV_ALIASES[h.trim().toLowerCase()] || h.trim().toLowerCase());
  if (!keys.some((k) => k === 'slug' || k === 'name')) throw new Error(`У першому рядку мають бути назви колонок: ${CSV_COLS.join(';')}`);
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()]).filter(([k]) => CSV_COLS.includes(k))));
}
// Діалог попереднього перегляду імпорту: що зміниться
const impDlg = $('#import-dialog');
const yesNo = (v) => (v === undefined || v === '' ? '' : /^(1|true|так|yes|y|\+|є|да|on)$/i.test(String(v).trim()) ? 'так' : 'ні');
function confirmImport(rows) {
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const slugOf = (r) => (r.slug || '').trim().toLowerCase();
  let upd = 0;
  let add = 0;
  const preview = rows.slice(0, 8).map((r) => {
    const p = bySlug.get(slugOf(r)) || products.find((x) => r.name && x.name.toLowerCase() === r.name.toLowerCase());
    const price = r.price ? (p && String(p.price) !== r.price.replace(/[\s\u00a0]/g, '') ? `${fmtNum(p.price)} → <b>${esc(r.price)}</b>` : esc(r.price)) : '<span class="muted">без змін</span>';
    const stock = r.in_stock !== undefined && r.in_stock !== '' ? yesNo(r.in_stock) : '<span class="muted">без змін</span>';
    // стара ціна (закреслена): порожня клітинка в колонці old_price прибирає знижку
    const newOld = 'old_price' in r ? String(r.old_price || '').replace(/[\s\u00a0]/g, '') : null;
    const curOld = p && p.old_price ? String(p.old_price) : '';
    const oldCell = newOld === null ? '<span class="muted">без змін</span>'
      : newOld === curOld ? (newOld ? fmtNum(newOld) : '—')
      : `${curOld ? fmtNum(curOld) : '—'} → <b>${newOld ? esc(newOld) : 'прибрати знижку'}</b>`;
    return `<tr><td>${esc(r.name || p?.name || r.slug)}${p ? '' : ' <span class="pill pill--warn">новий</span>'}</td><td>${price}</td><td>${oldCell}</td><td>${stock}</td></tr>`;
  }).join('');
  for (const r of rows) (bySlug.has(slugOf(r)) ? upd++ : add++);
  $('.js-imp-summary', impDlg).textContent = `Рядків у файлі: ${rows.length}. Перевірте, що назви читаються правильно.`;
  $('.js-imp-rows', impDlg).innerHTML = preview;
  $('.js-imp-note', impDlg).textContent = rows.length > 8 ? `…та ще ${rows.length - 8}. Приблизно: оновиться ${upd}, нових ${add}.` : `Приблизно: оновиться ${upd}, нових ${add}.`;
  $('.js-imp-errors', impDlg).textContent = '';
  $('.js-imp-ok', impDlg).hidden = false;
  $('.js-imp-cancel', impDlg).textContent = 'Скасувати';
  openDialog(impDlg);
  return new Promise((resolve) => {
    const done = (v) => { $('.js-imp-ok', impDlg).onclick = $('.js-imp-cancel', impDlg).onclick = null; closeDialog(impDlg); resolve(v); };
    $('.js-imp-ok', impDlg).onclick = () => done(true);
    $('.js-imp-cancel', impDlg).onclick = () => done(false);
    impDlg.oncancel = (e) => { e.preventDefault(); done(false); };
  });
}
function showImportErrors(errors) {
  $('.js-imp-summary', impDlg).textContent = 'Ці рядки не імпортовано — виправте їх у файлі й імпортуйте ще раз:';
  $('.js-imp-rows', impDlg).innerHTML = '';
  $('.js-imp-note', impDlg).textContent = '';
  $('.js-imp-errors', impDlg).textContent = errors.join('\n');
  $('.js-imp-ok', impDlg).hidden = true;
  $('.js-imp-cancel', impDlg).textContent = 'Зрозуміло';
  $('.js-imp-cancel', impDlg).onclick = () => closeDialog(impDlg);
  openDialog(impDlg);
}

$('.js-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const rows = parseCsv(await readCsvFile(file));
    if (!rows.length) throw new Error('У файлі немає рядків з даними');
    if (!(await confirmImport(rows))) return;
    const res = await api('/api/admin/import', { method: 'POST', body: { rows } });
    toast(`Оновлено: ${res.updated}, створено: ${res.created}${res.errors.length ? `, помилок: ${res.errors.length}` : ''}`, res.errors.length ? 'error' : 'ok');
    if (res.errors.length) showImportErrors(res.errors);
    loadProducts();
  } catch (ex) { toast(ex.message, 'error'); }
});

// ---------- Заявки та чати ----------
const KIND = { callback: ['Дзвінок', ''], consult: ['Підбір', ''], order: ['Замовлення', 'warn'], quick: ['1 клік', 'warn'] };
const fmtTime = (s) => new Date(s.replace(' ', 'T') + 'Z').toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
async function loadInbox() {
  try {
    const { leads, chats, reviews = [] } = await api('/api/admin/inbox');
    chats.sort((a, b) => (b.last_sender === 'visitor') - (a.last_sender === 'visitor'));
    $('.js-inbox-time').textContent = `оновлено о ${new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`;
    const dayLabel = (iso) => {
      const d = new Date(iso.replace(' ', 'T') + 'Z');
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const diff = Math.floor((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
      return diff <= 0 ? 'Сьогодні' : diff === 1 ? 'Вчора' : 'Раніше';
    };
    let lastGroup = '';
    $('.js-leads').innerHTML = leads.length ? leads.map((l) => {
      const g = dayLabel(l.created_at);
      const head = g !== lastGroup ? `<h3 class="group-h">${g}</h3>` : '';
      lastGroup = g;
      return head + `
      <article class="item">
        <div class="item__head"><span class="pill ${KIND[l.kind]?.[1] === 'warn' ? 'pill--warn' : ''}">${KIND[l.kind]?.[0] || l.kind} #${l.id}</span><b>${esc(l.name || 'Без імені')}</b><a href="tel:${esc(l.phone)}">${esc(l.phone)}</a><time>${fmtTime(l.created_at)}</time></div>
        ${l.items.length ? `<ul>${l.items.map((i) => `<li>${esc(i.name)} × ${i.qty} — ${money(i.price * i.qty)}</li>`).join('')}</ul><p><b>Разом: ${money(l.total)}</b></p>` : ''}
        ${l.comment ? `<p>${esc(l.comment)}</p>` : ''}
        ${l.tg_sent ? '' : '<p class="muted">⚠️ Не надіслано в Telegram (бот не налаштований)</p>'}
      </article>`;
    }).join('') : '<p class="muted">Заявок поки немає.</p>';
    $('.js-chats').innerHTML = chats.length ? chats.map((c) => `
      <article class="item${c.last_sender === 'visitor' ? ' item--attention' : ''}">
        <div class="item__head"><span class="pill">Чат #${c.id}</span><b>${esc(c.name || c.contact || 'Відвідувач')}</b>${c.name && c.contact ? `<span class="muted">${esc(c.contact)}</span>` : ''}<time>${c.last_at ? fmtTime(c.last_at) : ''}</time></div>
        <p>${c.last_sender === 'operator' ? '<span class="muted">Ви:</span> ' : c.last_sender === 'bot' ? '<span class="muted">🤖 Бот:</span> ' : ''}${esc(c.last_text || '')}</p>
        <p class="muted">Повідомлень: ${c.count}${c.mode === 'human' ? ' · 🙋 веде менеджер' : ''}${c.last_sender === 'visitor' ? ' · <b style="color:var(--sale)">очікує відповіді</b>' : ''}</p>
      </article>`).join('') : '<p class="muted">Чатів поки немає.</p>';
    const pending = reviews.filter((r) => !r.approved).length;
    $('.js-rev-count').textContent = pending;
    $('.js-rev-count').hidden = !pending;
    $('.js-reviews').innerHTML = reviews.length ? reviews.map((r) => `
      <article class="item${r.approved ? '' : ' item--attention'}" data-review="${r.id}">
        <div class="item__head"><span class="pill${r.approved ? '' : ' pill--warn'}">${r.approved ? 'Опубліковано' : 'На модерації'}</span><b>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b><span>${esc(r.author || 'Без імені')}</span><time>${fmtTime(r.created_at)}</time></div>
        <p class="muted">${r.product_slug ? `<a href="/p/${encodeURIComponent(r.product_slug)}#reviews" target="_blank" rel="noopener">${esc(r.product_name)}</a>` : 'Товар видалено'}</p>
        <p>${esc(r.text)}</p>
        <div class="editor__actions" style="margin-top:8px"><button class="btn btn-ghost danger js-del-review">Видалити</button>${r.approved ? '' : '<button class="btn btn-primary js-approve" style="margin-left:auto">Опублікувати</button>'}</div>
      </article>`).join('') : '<p class="muted">Відгуків поки немає. Попросіть покупців залишити відгук після доставки — зірки зʼявляться в Google.</p>';
  } catch (e) { toast(e.message, 'error'); }
}
$('.js-refresh-inbox').addEventListener('click', loadInbox);
$('.js-reviews').addEventListener('click', async (e) => {
  const item = e.target.closest('[data-review]');
  if (!item) return;
  const id = item.dataset.review;
  try {
    if (e.target.closest('.js-approve')) { await api(`/api/admin/reviews/${id}`, { method: 'POST' }); toast('Відгук опубліковано'); }
    else if (e.target.closest('.js-del-review')) {
      if (!confirm('Видалити відгук?')) return;
      await api(`/api/admin/reviews/${id}`, { method: 'DELETE' }); toast('Відгук видалено');
    } else return;
    loadInbox();
  } catch (ex) { toast(ex.message, 'error'); }
});

// Лічильник символів для SEO-полів
function updateCount(el) {
  const note = el.parentElement.querySelector('.js-count-note');
  const n = el.value.length;
  const max = Number(el.dataset.max);
  note.textContent = `${n} / ${max}${n > max ? ' — Google обріже текст' : n ? '' : ' · порожньо — сформується автоматично'}`;
  note.style.color = n > max ? 'var(--sale)' : '';
}
$$('.js-count').forEach((el) => el.addEventListener('input', () => updateCount(el)));

// ---------- Налаштування ----------
async function loadSettings() {
  try {
    const [s, me] = await Promise.all([api('/api/admin/settings'), api('/api/admin/me')]);
    const f = $('.js-settings');
    for (const k of Object.keys(s)) if (f.elements[k]) f.elements[k].value = s[k];
    $('.js-sitemap-url').textContent = `${location.origin}/sitemap.xml`;
    $('.js-feed-url').textContent = `${location.origin}/merchant-feed.xml`;
    const t = me.telegram || {};
    const ready = t.token && t.chat;
    $('.js-tg-status').innerHTML = ready
      ? '<div class="status-ok">✓ Бот підключено — заявки й повідомлення з чату надходять у Telegram</div>'
      : `<div class="status-warn">Бот ще не підключений — заявки зберігаються тут, у вкладці «Заявки й чати», але в Telegram не приходять.</div>
        <span><i class="dot ${t.token ? 'dot--ok' : ''}"></i>Токен бота ${t.token ? 'додано' : 'не додано'}</span>
        <span><i class="dot ${t.chat ? 'dot--ok' : ''}"></i>ID чату ${t.chat ? 'додано' : 'не додано'}</span>`;
    $('.js-tg-steps').open = !ready;
    const btn = $('.js-tg-setup');
    btn.textContent = ready ? 'Надіслати тестове повідомлення' : 'Підключити бота';
    btn.className = `btn ${ready ? 'btn-ghost' : 'btn-primary'} js-tg-setup`;
  } catch (e) { toast(e.message, 'error'); }
}
$('.js-settings').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target));
  try {
    const saved = await api('/api/admin/settings', { method: 'PUT', body });
    for (const k of Object.keys(saved)) if (e.target.elements[k]) e.target.elements[k].value = saved[k];
    toast('Налаштування збережено');
  } catch (ex) { toast(ex.message, 'error'); }
});
$('.js-tg-setup').addEventListener('click', async (e) => {
  e.target.disabled = true;
  try {
    const r = await api('/api/telegram/setup', { method: 'POST' });
    toast(r.chat_ok ? `Бот @${r.bot} підключено — перевірте Telegram` : `Бот @${r.bot} знайдено`);
    if (r.hint) toast(r.hint, 'error');
  } catch (ex) { toast(ex.message, 'error'); } finally { e.target.disabled = false; }
});

// ---------- Старт ----------
async function start() {
  $('#login').hidden = true;
  $('#app').hidden = false;
  await loadProducts().catch((e) => toast(e.message, 'error'));
  const tab = location.hash.slice(1);
  setTab(['products', 'inbox', 'settings'].includes(tab) ? tab : 'products');
  api('/api/admin/inbox').then(({ chats, reviews = [] }) => {
    const waiting = chats.filter((c) => c.last_sender === 'visitor').length + reviews.filter((r) => !r.approved).length;
    const b = $('.js-inbox-count');
    b.textContent = waiting; b.hidden = !waiting;
  }).catch(() => {});
}

api('/api/admin/me').then((me) => {
  if (me.admin) start();
  else showLogin(me.password_set ? '' : 'Адмінку ще не налаштовано: задайте ADMIN_PASSWORD у Cloudflare Pages → Settings → Variables.');
}).catch(() => showLogin('Сервер недоступний'));
