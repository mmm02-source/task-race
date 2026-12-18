/* ════════════════════════════════════════════════════════════════════
   ديمة — controller dashboard (لوحة الإشراف).
   No link to this page exists in the player site. Every action calls an
   admin_* database function that itself checks: role = admin, account
   active, and a controller login made through the shared admin link (ctlKey). Nothing here can read a
   participant's private ديمة activity: the database offers no such function.
   ════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';
const CONF = window.RACE_CONFIG || {};
const root = document.getElementById('ctl');
if (!CONF.url || !window.supabase) { root.innerHTML = '<div class="loading">تعذّر الاتصال.</div>'; return; }
// the live site and /preview/ share one browser storage (same domain): keep their logins apart, and drop the old shared key
const AUTH_KEY = CONF.env === 'test' ? 'dima-test-auth' : 'dima-live-auth';
try { localStorage.removeItem('dima-auth'); } catch {}
const BAD_TOKEN = e => /suitable key|wrong key type|bad_jwt|invalid jwt|jwt expired|JWSError|invalid claim/i.test((e && (e.message || e.code)) || '');
const sb = window.supabase.createClient(CONF.url, CONF.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY } });

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = new Intl.NumberFormat('en-US'), num = n => NF.format(n ?? 0);
const $ = id => document.getElementById(id);
let CFG = null, ME = null, TAB = 'overview', SUB = {}, DATA = {}, TEXTS = {}, EDITOR = { key: null, sec: 'dima', view: 'home', theme: 'day', width: 390 };
const ERR = { not_authorized: 'غير مصرّح: يلزم حساب إشراف', username_taken: 'هذا الاسم مستخدم', invalid_username: 'الاسم غير صالح (2–24 حرفًا بلا رموز)', not_found: 'غير موجود', invalid_credentials: 'اسم المستخدم أو كلمة المرور غير صحيحة',
  already_started: 'لا يمكن تغيير البداية أو المنطقة الزمنية بعد بدء النشاط', date_in_past: 'التاريخ في الماضي', invalid_dates: 'التواريخ غير صحيحة',
  invalid_timezone: 'منطقة زمنية غير معروفة', section_locked: 'لا يمكن نقل مهمة صدرت إلى القسم الآخر', invalid_appearance: 'قيمة مظهر غير مسموحة',
  invalid_font: 'رابط الخط غير مسموح', weak_password: 'كلمة المرور من 6 إلى 72 حرفًا', not_self: 'لا يمكنك إيقاف حسابك', too_large: 'المحتوى كبير جدًا', invalid_points: 'رقم غير صحيح' };
function errMsg(e) {
  const m = String(e?.message || e || '');
  if (/invalid login credentials/i.test(m)) return ERR.invalid_credentials;
  const k = Object.keys(ERR).find(k => m.includes(k)); if (k) return ERR[k];
  if (/violates check constraint/.test(m)) return 'قيمة غير صحيحة في أحد الحقول';
  return m || 'حدث خطأ';
}
async function rpc(name, args) { const { data, error } = await sb.rpc(name, args || {}); if (error) throw error; return data; }
function toast(msg, bad) { const el = document.createElement('div'); el.className = 'toast glass-strong' + (bad ? ' bad' : ''); el.textContent = msg; $('toasts').appendChild(el); setTimeout(() => el.remove(), 3500); }
const tz = () => CFG?.game?.tz || 'Asia/Riyadh';
// "YYYY-MM-DDTHH:MM" in the game time zone ⇄ ISO timestamp
function zonedToIso(local) {
  if (!local) return '';
  const want = Date.parse(local + ':00Z'); let guess = want;
  for (let i = 0; i < 3; i++) { const shown = Date.parse(new Date(guess).toLocaleString('en-US', { timeZone: tz() }) + ' UTC'); guess += want - shown; }
  return new Date(guess).toISOString();
}
function isoToZoned(iso) {
  if (!iso) return '';
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso));
  const g = k => p.find(x => x.type === k)?.value; return `${g('year')}-${g('month')}-${g('day')}T${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}`;
}
const fmtDT = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz() }).format(new Date(iso)) : '—';
const fmtD = d => d ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z')) : '—';

// ── sign in ──
// The controller login only exists with the shared admin link (controller.html#<key>). Each controller then signs in
// with their own name + password; the database turns key + name into the login id (controller_login_email) and
// accepts controller work only from such logins (is_admin), so this is real protection, not just a hidden form.
const KEY_RE = /^[a-z2-7]{32}$/;
const ctlKey = () => { const h = decodeURIComponent((location.hash || '').slice(1)).trim().toLowerCase(); return KEY_RE.test(h) ? h : null; };
function renderNotFound() {
  document.title = 'الصفحة غير موجودة';
  root.innerHTML = `<div class="auth"><div class="auth-box glass-panel center"><h1>الصفحة غير موجودة</h1>
    <p class="small muted" style="margin:10px 0 18px">الرابط الذي فتحتِه غير صحيح.</p><a class="btn" href="./">العودة إلى الموقع</a></div></div>`;
}
async function boot(retried) {
  const key = ctlKey();
  const { data: { session } } = await sb.auth.getSession();
  if (!session && !(key && await rpc('controller_link', { p_key: key }).catch(() => false))) return renderNotFound();
  try { CFG = await rpc('public_config'); } catch (e) {
    // a stale login (e.g. from another copy of the site) must never lock the page: forget it and start again
    if (BAD_TOKEN(e) && !retried) { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); try { localStorage.removeItem(AUTH_KEY); } catch {} return boot(true); }
    root.innerHTML = `<div class="loading">${esc(errMsg(e))}</div>`; return;
  }
  if (!session) return renderLogin();
  await afterLogin();
}
function renderLogin(msg = '') {
  const key = ctlKey(); if (!key) return renderNotFound();
  root.innerHTML = `<div class="auth"><div class="auth-box glass-panel"><h1 class="center">لوحة الإشراف</h1>
    <form id="lf"><div class="field"><label class="label" for="lName">اسم الإشراف</label><input class="input" id="lName" autocomplete="username" placeholder="مثال: إشراف1" autofocus></div>
    <div class="field"><label class="label" for="lPw">كلمة المرور</label><input class="input" id="lPw" type="password" autocomplete="current-password"></div>
    <button class="btn block" type="submit">دخول</button><div id="lMsg">${msg ? `<div class="note err">${esc(msg)}</div>` : ''}</div></form></div></div>`;
  $('lf').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = ev.target.querySelector('button'); b.disabled = true;
    try {
      const name = $('lName').value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).trim();
      if (!name) throw new Error('اكتبي اسم الإشراف.');
      const email = await rpc('controller_login_email', { p_key: key, p_name: name });
      if (!email) return renderNotFound();
      const { error } = await sb.auth.signInWithPassword({ email, password: $('lPw').value });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'الاسم أو كلمة المرور غير صحيحة.' : error.message);
      await afterLogin();
    } catch (e) { b.disabled = false; $('lMsg').innerHTML = `<div class="note err">${esc(errMsg(e))}</div>`; }
  });
}
async function afterLogin() {
  let st; try { st = await rpc('my_state'); } catch (e) { await sb.auth.signOut({ scope: 'local' }); return renderLogin(errMsg(e)); }
  if (st.me.role !== 'admin') { await sb.auth.signOut({ scope: 'local' }); return renderLogin('هذا الحساب ليس حساب إشراف.'); }
  ME = st.me;
  return renderApp();
}

// ── app shell ──
const TABS = [['overview', 'نظرة عامة'], ['dima', 'إدارة ديمة'], ['mishkah', 'إدارة مشكاة'], ['look', 'المظهر والمحتوى'], ['settings', 'الإعدادات والاستعادة']];
function renderApp() {
  root.innerHTML = `<div class="ctl-shell"><aside class="ctl-side glass"><div class="brand-mini"><span>ديمة</span> <b>الإشراف</b></div>
    <nav>${TABS.map(([k, l]) => `<button data-act="tab" data-v="${k}" aria-current="${TAB === k ? 'page' : 'false'}">${l}</button>`).join('')}</nav>
    <div class="side-foot"><span class="tiny muted">${esc(ME.name)}</span><button class="btn ghost sm" data-act="logout">خروج</button></div></aside>
    <section class="ctl-main" id="main"></section></div>`;
  showTab(TAB);
}
async function showTab(k) {
  TAB = k;
  document.querySelectorAll('.ctl-side nav button').forEach(b => b.setAttribute('aria-current', b.dataset.v === k ? 'page' : 'false'));
  const main = $('main'); main.innerHTML = '<div class="loading small">جارٍ التحميل…</div>';
  try { await VIEWS[k](main); } catch (e) { main.innerHTML = `<div class="note err">${esc(errMsg(e))}</div>`; if (/not_authorized/.test(e.message || '')) setTimeout(afterLogin, 1500); }
}
const subnav = (key, items) => `<div class="seg sub" data-n="${items.length}" data-i="${Math.max(0, items.findIndex(x => x[0] === SUB[key]))}"><span class="seg-ind"></span>${items.map(([k, l]) => `<button data-act="sub" data-k="${key}" data-v="${k}" aria-pressed="${SUB[key] === k}">${l}</button>`).join('')}</div>`;

// ════════ overview ════════
const VIEWS = {};
VIEWS.overview = async main => {
  const o = await rpc('admin_overview'); DATA.ov = o;
  const st = { pre: 'لم يبدأ', active: 'جارٍ', grace: 'مهلة الإكمال', completed: 'انتهى', finalized: 'اعتُمدت النتائج' }[o.state] || o.state;
  const sch = s => o.schedule?.[s] || {};
  const card = (v, l) => `<div class="stat glass"><b>${typeof v === 'number' ? num(v) : esc(v)}</b><span>${l}</span></div>`;
  main.innerHTML = `<h1>نظرة عامة</h1><p class="muted small">اليوم ${esc(fmtD(o.today))} · الحالة: ${esc(st)}${o.config.paused_since ? ' · متوقف مؤقتًا' : ''}${o.config.maintenance ? ' · صيانة' : ''}</p>
    <h2 class="h">التسجيل</h2><div class="stat-grid">${card(o.players, 'حسابات')}${card(o.newToday, 'تسجيلات اليوم')}${card(o.activeToday, 'نشطات اليوم')}${card(o.onboarded, 'أكملن البداية')}${card(o.disabled, 'موقوفة')}</div>
    <h2 class="h">مشكاة</h2><div class="stat-grid">${card(o.participants, 'مشاركات')}${card(o.individuals, 'فرديات')}${card(o.pairsConfirmed, 'ثنائيات مؤكدة')}${card(o.pairsPending, 'ثنائيات بانتظار')}</div>
    <h2 class="h">الجدولة</h2><div class="grid2">${['dima', 'mishkah'].map(s => `<div class="glass pad"><h3>${s === 'dima' ? 'ديمة' : 'مشكاة'}</h3>
      <p class="small">قوالب: ${num(sch(s).templates)} · صدرت: ${num(sch(s).released)} · مفتوحة الآن: ${num(sch(s).open)} · قادمة: ${num(sch(s).upcoming)}</p>
      <p class="small muted">آخر تاريخ مجدول: ${esc(fmtD(sch(s).lastDate))}${sch(s).nextOpen ? ` · التالي: ${esc(fmtDT(new Date(sch(s).nextOpen).toISOString()))}` : ''}</p>
      ${!sch(s).upcoming && o.state !== 'completed' ? '<p class="note">لا توجد مهام مجدولة قادمة في هذا القسم.</p>' : ''}</div>`).join('')}</div>
    <h2 class="h">الاقتباسات والسلامة</h2><div class="grid2"><div class="glass pad"><p class="small">اقتباسات مفعّلة: ${num(o.quotes.enabled)}</p>
      <p class="small muted">اقتباس اليوم: ${o.quotes.today ? esc(o.quotes.today.text) : 'لا يوجد — يُخفى القسم عند اللاعبات'}</p></div>
      <div class="glass pad"><p class="small">أخطاء من المتصفحات (24 ساعة): ${num(o.errors24h)}</p>
      <p class="small muted">آخر نسخة احتياطية مسجلة: ${o.lastBackup ? esc(fmtDT(o.lastBackup.at)) : 'لا يوجد سجل بعد'}</p></div></div>
    <p class="tiny faint" style="margin-top:20px">لا تعرض هذه اللوحة أي نشاط شخصي من قسم ديمة لأي مشاركة؛ قاعدة البيانات لا توفر ذلك.</p>`;
};

// ════════ templates (tasks) — shared by ديمة and مشكاة ════════
// the next Wednesday (new memorization tasks open every Wednesday 00:00 in the game time zone)
function nextWed() { const d = new Date(Date.now() + 864e5); while (d.getUTCDay() !== 3) d.setUTCDate(d.getUTCDate() + 1); const s = d.toISOString().slice(0, 10); return s < CFG.game.start ? (() => { const x = new Date(CFG.game.start + 'T12:00:00Z'); while (x.getUTCDay() !== 3) x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); })() : s; }
const KIND = { daily: 'يومية (تُفتح 48 ساعة)', weekly: 'أسبوعية (7 أيام)', bonus: 'لمرة واحدة بموعد فتح وإغلاق' };
async function templatesView(main, sec) {
  const list = await rpc('admin_templates', { p_section: sec }); DATA['tpl_' + sec] = list;
  const rows = list.map(t => `<tr class="${t.active ? '' : 'off'}"><td><b>${esc(t.title)}</b>${t.category ? `<div class="tiny muted">${esc(t.category)}</div>` : ''}</td>
    <td>${esc(KIND[t.kind].split(' (')[0])}</td><td class="num">${esc(t.kind === 'bonus' ? fmtDT(t.opens_at) + ' ← ' + fmtDT(t.closes_at) : fmtD(t.start_date) + (t.end_date ? ' – ' + fmtD(t.end_date) : (t.kind === 'daily' ? ' – حتى النهاية' : '')))}</td>
    ${sec === 'mishkah' ? `<td class="num">${num(t.points)} / ${num(t.late_points ?? 5)}</td><td class="num">${num(t.completions)}</td>` : `<td>${t.optional || t.kind === 'bonus' ? 'اختيارية' : t.counts_streak ? 'تُحسب في السلسلة' : 'لا تُحسب'}</td>`}
    <td class="num">${num(t.released)}/${num(t.instances)}</td><td>${t.active ? 'مفعّلة' : 'متوقفة'}</td>
    <td class="row"><button class="btn secondary sm" data-act="editTpl" data-sec="${sec}" data-v="${t.id}">تعديل</button>
      <button class="btn ghost sm danger" data-act="purgeTpl" data-v="${t.id}" data-n="${esc(t.title)}">حذف</button></td></tr>`).join('');
  main.insertAdjacentHTML('beforeend', `<div class="row" style="justify-content:space-between;margin-top:14px"><h2>${sec === 'dima' ? 'المهام والعادات الشخصية' : 'مهام المسابقة'}</h2>
    <button class="btn sm" data-act="editTpl" data-sec="${sec}" data-v="">+ مهمة جديدة</button></div>
    <p class="small muted">${sec === 'dima' ? 'تُنشأ نسخة خاصة لكل مشاركة. يمكن جدولة عادات متدرجة: عادة أ من الأسبوع الأول، ثم ب من الأسبوع الثاني… وتبقى السابقة مستمرة حتى تاريخ انتهائها.' : 'النقاط تُحسب في مشكاة فقط ولا تؤثر في ديمة. مهام الحفظ: اختاري «أسبوعية» وتاريخ بداية يوم أربعاء — تُفتح الأربعاء 00:00 بتوقيت مكة، وتُحسب كاملة حتى الثلاثاء 11:59 م، ثم تبقى متاحة بنقاط التأخير حتى الموعد النهائي للمسابقة. تعديل النقاط يغيّر المهام القادمة فقط.'}</p>
    <div class="table-wrap glass-light"><table><thead><tr><th>العنوان</th><th>النوع</th><th>المواعيد</th>${sec === 'mishkah' ? '<th>النقاط (في الموعد / متأخرة)</th><th>إنجازات</th>' : '<th>السلسلة</th>'}<th>صدرت</th><th>الحالة</th><th></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="8" class="center muted">لا توجد مهام بعد.</td></tr>'}</tbody></table></div>
    <details class="glass-light pad" style="margin-top:14px"><summary><b>معاينة الجدول القادم</b> <span class="tiny muted">(ماذا سيظهر في كل يوم)</span></summary>
      <div class="row wrap" style="margin-top:8px"><label class="tiny">من<input class="input" type="date" id="spFrom" value="${esc([new Intl.DateTimeFormat("en-CA", { timeZone: tz() }).format(new Date()), CFG.game.start].sort().at(-1))}"></label>
      <label class="tiny">عدد الأيام<input class="input" type="number" id="spDays" min="1" max="120" value="${sec === 'mishkah' ? 56 : 14}" style="width:90px"></label>
      <button class="btn secondary sm" data-act="schedPrev" data-sec="${sec}">عرض</button></div><div id="spOut"></div></details>`);
}
function tplForm(sec, id) {
  const t = (DATA['tpl_' + sec] || []).find(x => x.id === +id) || { kind: sec === 'mishkah' ? 'weekly' : 'daily', start_date: sec === 'mishkah' ? nextWed() : CFG.game.start, end_date: sec === 'mishkah' ? nextWed() : '', points: 10, late_points: 5, active: true, counts_streak: true, optional: false, sort: 0 };
  const released = t.released > 0;
  modal(`<h2>${id ? 'تعديل مهمة' : 'مهمة جديدة'} · ${sec === 'dima' ? 'ديمة' : 'مشكاة'}</h2>
    <form id="tf" class="form">
      <label>العنوان<input class="input" name="title" maxlength="120" required value="${esc(t.title || '')}"></label>
      <label>الوصف<textarea class="input" name="description" maxlength="1000" rows="2">${esc(t.description || '')}</textarea></label>
      <label>التكرار<select class="input" name="kind">${Object.entries(KIND).filter(([k]) => sec === 'mishkah' || k !== 'weekly').map(([k, l]) => `<option value="${k}" ${t.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="grid2 k-dw"><label>تاريخ البداية<input class="input" type="date" name="start_date" value="${esc(t.start_date || '')}"></label>
        <label>تاريخ الانتهاء (اختياري)<input class="input" type="date" name="end_date" value="${esc(t.end_date || '')}"></label></div>
      <div class="grid2 k-b"><label>يُفتح (بتوقيت ${esc(tz())})<input class="input" type="datetime-local" name="opens_at" value="${esc(isoToZoned(t.opens_at))}"></label>
        <label>يُغلق<input class="input" type="datetime-local" name="closes_at" value="${esc(isoToZoned(t.closes_at))}"></label></div>
      <div class="grid2">${sec === 'mishkah' ? `<label>النقاط في الموعد<input class="input" type="number" name="points" min="1" max="1000" value="${esc(t.points ?? 10)}"></label><label>النقاط بعد الموعد<input class="input" type="number" name="late_points" min="0" max="1000" value="${esc(t.late_points ?? 5)}"></label>` : `<label>التصنيف (اختياري)<input class="input" name="category" maxlength="40" value="${esc(t.category || '')}"></label>`}
        <label>ترتيب العرض<input class="input" type="number" name="sort" value="${esc(t.sort ?? 0)}"></label></div>
      ${sec === 'dima' ? `<label class="chk"><input type="checkbox" name="counts_streak" ${t.counts_streak ? 'checked' : ''}> تُحسب في سلسلة الاستمرار</label>
        <label class="chk"><input type="checkbox" name="optional" ${t.optional ? 'checked' : ''}> اختيارية (لا تؤثر في السلسلة ولا في يوم مكتمل)</label>` : ''}
      <label class="chk"><input type="checkbox" name="active" ${t.active ? 'checked' : ''}> مفعّلة</label>
      ${released ? '<p class="note">صدرت نسخ من هذه المهمة: تعديلها يغيّر النسخ القادمة فقط، والسجلات السابقة تبقى كما هي.</p>' : ''}
      <div class="row"><button class="btn" type="submit">حفظ</button><button class="btn ghost" type="button" data-act="closeModal">إلغاء</button>
      ${id ? `<button class="btn secondary sm" type="button" data-act="delTpl" data-sec="${sec}" data-v="${id}" style="margin-inline-start:auto">${released ? 'إيقاف' : 'حذف'}</button>
        <button class="btn ghost sm danger" type="button" data-act="purgeTpl" data-v="${id}" data-n="${esc(t.title)}">حذف نهائي</button>` : ''}</div><div id="tfMsg"></div></form>`);
  const f = $('tf'), sync = () => { const b = f.kind.value === 'bonus'; f.querySelector('.k-dw').hidden = b; f.querySelector('.k-b').hidden = !b; };
  f.kind.addEventListener('change', sync); sync();
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const p = { id: id || '', section: sec, kind: f.kind.value, title: f.title.value, description: f.description.value, sort: f.sort.value, active: f.active.checked,
      start_date: f.kind.value === 'bonus' ? (f.opens_at.value || '').slice(0, 10) : f.start_date.value, end_date: f.kind.value === 'bonus' ? '' : f.end_date.value,
      opens_at: f.kind.value === 'bonus' ? zonedToIso(f.opens_at.value) : '', closes_at: f.kind.value === 'bonus' ? zonedToIso(f.closes_at.value) : '' };
    if (sec === 'mishkah') { p.points = f.points.value; p.late_points = f.late_points.value; } else { p.category = f.category.value; p.counts_streak = f.counts_streak.checked; p.optional = f.optional.checked; }
    if (!p.start_date) return $('tfMsg').innerHTML = '<div class="note err">حدّدي التاريخ.</div>';
    try { await rpc('admin_save_template', { p }); closeModal(); toast('حُفظت المهمة'); showTab(TAB); } catch (e) { $('tfMsg').innerHTML = `<div class="note err">${esc(errMsg(e))}</div>`; }
  });
}

// ════════ ديمة management ════════
VIEWS.dima = async main => {
  SUB.dima ||= 'tasks';
  main.innerHTML = `<h1>إدارة ديمة</h1><p class="small muted">القسم الشخصي: عادات ومهام خاصة، سلسلة الاستمرار، اقتباس اليوم. لا ترى اللوحة إنجازات أي مشاركة.</p>
    ${subnav('dima', [['tasks', 'المهام'], ['msgs', 'رسائل الاحتفال'], ['quotes', 'الاقتباسات']])}<div id="sub"></div>`;
  const s = $('sub');
  if (SUB.dima === 'tasks') return templatesView(s, 'dima');
  if (SUB.dima === 'ach') return achView(s);
  if (SUB.dima === 'msgs') return msgView(s);
  return quotesView(s);
};
const COND = { first_task: 'أول مهمة', streak: 'سلسلة أيام متتالية', total_tasks: 'عدد المهام المنجزة', success_days: 'عدد الأيام المكتملة', perfect_week: 'أسابيع كاملة',
  weekly_count: 'تحديات أسبوعية منجزة', bonus_count: 'مهام إضافية منجزة', habit_count: 'مرات إنجاز عادة معيّنة', game_complete: 'إكمال كل المهام' };
async function achView(s) {
  const list = await rpc('admin_achievements'); DATA.ach = list;
  if (!DATA.tpl_dima) DATA.tpl_dima = await rpc('admin_templates', { p_section: 'dima' });
  s.innerHTML = `<div class="row" style="justify-content:space-between;margin-top:14px"><h2>مكتبة الإنجازات</h2><button class="btn sm" data-act="editAch" data-v="">+ إنجاز جديد</button></div>
    <p class="small muted">صور PNG شفافة (حتى 2 ميغابايت). يُمنح الإنجاز ويُسحب تلقائيًا بحسب الشرط؛ الاحتفال يظهر عند المنح فقط.</p>
    <div class="inventory">${list.map(a => `<button class="slot ${a.active ? 'got' : 'locked'}" data-act="editAch" data-v="${a.id}"><div class="art">${a.image_url ? `<img class="px" src="${esc(a.image_url)}" alt="">` : '<div class="placeholder"></div>'}</div>
      <b>${esc(a.name)}</b><div class="tiny muted">${esc(COND[a.condition] || a.condition)}${['first_task', 'game_complete'].includes(a.condition) ? '' : ' · ' + num(a.threshold)}</div>${a.active ? '' : '<div class="tiny">مخفي</div>'}</button>`).join('') || '<div class="empty">لا توجد إنجازات.</div>'}</div>`;
}
function achForm(id) {
  const a = (DATA.ach || []).find(x => x.id === +id) || { condition: 'streak', threshold: 3, active: true, show_locked: true, sort: 0 };
  modal(`<h2>${id ? 'تعديل إنجاز' : 'إنجاز جديد'}</h2><form id="af" class="form">
    <div class="ach-edit"><div class="art" id="aPrev">${a.image_url ? `<img class="px" src="${esc(a.image_url)}" alt="">` : '<div class="placeholder"></div>'}</div>
      <label class="btn secondary sm file">رفع صورة PNG<input type="file" accept="image/png,image/webp" id="aFile" hidden></label></div>
    <input type="hidden" name="image_url" value="${esc(a.image_url || '')}">
    <label>الاسم<input class="input" name="name" maxlength="80" required value="${esc(a.name || '')}"></label>
    <label>الوصف<textarea class="input" name="description" rows="2" maxlength="400">${esc(a.description || '')}</textarea></label>
    <div class="grid2"><label>الشرط<select class="input" name="condition">${Object.entries(COND).map(([k, l]) => `<option value="${k}" ${a.condition === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>العدد المطلوب<input class="input" type="number" name="threshold" min="1" value="${esc(a.threshold ?? 1)}"></label></div>
    <label class="k-habit">العادة<select class="input" name="habit_template_id"><option value="">—</option>${(DATA.tpl_dima || []).filter(t => t.kind !== 'bonus').map(t => `<option value="${t.id}" ${a.habit_template_id === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select></label>
    <div class="grid2"><label>عنوان الاحتفال<input class="input" name="celebration_title" maxlength="80" value="${esc(a.celebration_title || '')}" placeholder="إنجاز جديد!"></label>
      <label>رسالة الاحتفال<input class="input" name="unlock_message" maxlength="300" value="${esc(a.unlock_message || '')}"></label></div>
    <div class="grid2"><label>تلميح وهو مقفل<input class="input" name="locked_hint" maxlength="200" value="${esc(a.locked_hint || '')}"></label>
      <label>الترتيب<input class="input" type="number" name="sort" value="${esc(a.sort ?? 0)}"></label></div>
    <label class="chk"><input type="checkbox" name="show_locked" ${a.show_locked ? 'checked' : ''}> يظهر مقفلًا قبل الحصول عليه</label>
    <label class="chk"><input type="checkbox" name="active" ${a.active ? 'checked' : ''}> مفعّل</label>
    <div class="row"><button class="btn" type="submit">حفظ</button><button class="btn ghost" type="button" data-act="closeModal">إلغاء</button>
    ${id ? `<button class="btn secondary sm" type="button" data-act="delAch" data-v="${id}" style="margin-inline-start:auto">حذف / إخفاء</button>` : ''}</div><div id="afMsg"></div></form>`);
  const f = $('af'), sync = () => { f.querySelector('.k-habit').hidden = f.condition.value !== 'habit_count'; };
  f.condition.addEventListener('change', sync); sync();
  $('aFile').addEventListener('change', async ev => {
    const file = ev.target.files[0]; if (!file) return;
    try { const url = await upload(file, 'achievements'); f.image_url.value = url; $('aPrev').innerHTML = `<img class="px" src="${esc(url)}" alt="">`; }
    catch (e) { $('afMsg').innerHTML = `<div class="note err">${esc(errMsg(e))}</div>`; }
  });
  f.addEventListener('submit', async ev => {
    ev.preventDefault();
    const p = Object.fromEntries(['name', 'description', 'condition', 'threshold', 'habit_template_id', 'celebration_title', 'unlock_message', 'locked_hint', 'sort', 'image_url'].map(k => [k, f[k].value]));
    p.id = id || ''; p.show_locked = f.show_locked.checked; p.active = f.active.checked;
    try { await rpc('admin_save_achievement', { p }); closeModal(); toast('حُفظ الإنجاز'); showTab(TAB); } catch (e) { $('afMsg').innerHTML = `<div class="note err">${esc(errMsg(e))}</div>`; }
  });
}
async function upload(file, folder) {
  if (file.size > 2 * 1024 * 1024) throw new Error('الملف أكبر من 2 ميغابايت');
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from('site-assets').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (error) throw error;
  return sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
}
async function msgView(s) {
  const list = await rpc('admin_messages');
  s.innerHTML = `<h2 style="margin-top:14px">رسائل احتفال السلسلة</h2>
    <p class="small muted">تظهر عند زيادة السلسلة. رسالة بلا رقم = الرسالة العامة؛ رسالة برقم = تظهر عند بلوغ ذلك العدد من الأيام. يمكن استخدام: {player_name} {streak} {days} {streak_days} {longest}</p>
    <div class="stack">${list.map(m => msgRow(m)).join('')}${msgRow({})}</div>`;
}
const msgRow = m => `<form class="glass-light pad row wrap msg-row" data-id="${m.id || ''}"><input class="input" style="width:110px" type="number" min="1" name="milestone" placeholder="كل يوم" value="${esc(m.milestone ?? '')}">
  <input class="input grow" name="text" maxlength="200" placeholder="نص الرسالة…" value="${esc(m.text || '')}">
  <label class="chk"><input type="checkbox" name="enabled" ${m.enabled !== false ? 'checked' : ''}> مفعّلة</label>
  <button class="btn sm" type="submit">${m.id ? 'حفظ' : 'إضافة'}</button>${m.id ? `<button class="btn ghost sm" type="button" data-act="delMsg" data-v="${m.id}">حذف</button>` : ''}</form>`;

async function quotesView(s) {
  const [list, shuf] = await Promise.all([rpc('admin_quotes'), rpc('admin_quote_shuffle', { p_on: null }).catch(() => null)]); DATA.quotes = list;
  const active = list.filter(q => !q.archived), arch = list.filter(q => q.archived);
  s.innerHTML = `<div class="row wrap" style="justify-content:space-between;margin-top:14px"><h2>مكتبة الاقتباسات</h2>
      <div class="row"><input class="input" type="date" id="qpDay" style="width:170px"><button class="btn secondary sm" data-act="qPreview">معاينة يوم</button></div></div>
    <p class="small muted">يتغير الاقتباس مرة كل يوم (بتوقيت ${esc(tz())}) ويبقى ثابتًا طوال اليوم. الاقتباس المجدول لتاريخ يظهر في ذلك اليوم؛ وباقي الأيام تأخذ الاقتباس المفعّل التالي الأقل استخدامًا حتى تُستخدم كلها، ثم تتكرر (والاقتباسات الجديدة تظهر أولًا). إن لم يوجد اقتباس يُخفى القسم.</p>
    <div class="glass-light pad row wrap" style="margin:10px 0;align-items:center" ${shuf === null ? 'hidden' : ''}><label class="chk grow" style="margin:0"><input type="checkbox" id="qShuf" ${shuf ? 'checked' : ''}> <b>ترتيب عشوائي</b>
      <span class="small muted">— اقتباس مختلف كل يوم بترتيب عشوائي بدل ترتيب القائمة، ولا يتكرر اقتباس قبل أن تظهر كل الاقتباسات. الاقتباسات المجدولة لتاريخ تبقى في موعدها.</span></label></div>
    <div id="qpOut"></div>
    <details class="glass-light pad" style="margin:12px 0"><summary><b>إضافة عدة اقتباسات دفعة واحدة</b></summary>
      <p class="tiny muted">سطر لكل اقتباس. لإضافة القائل: النص | القائل</p><textarea class="input" id="qBulk" rows="5"></textarea>
      <button class="btn sm" data-act="qBulk" style="margin-top:8px">إضافة</button></details>
    <div class="stack" id="qList">${active.map((q, i) => quoteRow(q, i, active.length)).join('')}${quoteRow({ enabled: true, show_author: true }, -1)}</div>
    ${arch.length ? `<details style="margin-top:14px"><summary>المؤرشفة (${num(arch.length)})</summary><div class="stack">${arch.map(q => quoteRow(q, -2)).join('')}</div></details>` : ''}`;
}
const quoteRow = (q, i, n) => `<form class="glass-light pad quote-row" data-id="${q.id || ''}">
  <textarea class="input" name="text" rows="2" maxlength="600" placeholder="${q.id ? '' : 'اقتباس جديد…'}">${esc(q.text || '')}</textarea>
  <div class="row wrap"><input class="input" name="author" maxlength="120" placeholder="القائل / المصدر (اختياري)" value="${esc(q.author || '')}" style="flex:1 1 180px">
    <label class="tiny">مجدول ليوم<input class="input" type="date" name="scheduled_date" value="${esc(q.scheduled_date || '')}"></label>
    <label class="chk"><input type="checkbox" name="show_author" ${q.show_author ? 'checked' : ''}> إظهار القائل</label>
    <label class="chk"><input type="checkbox" name="enabled" ${q.enabled ? 'checked' : ''}> مفعّل</label>
    <input type="hidden" name="archived" value="${q.archived ? '1' : ''}">
    <button class="btn sm" type="submit">${q.id ? 'حفظ' : 'إضافة'}</button>
    ${q.id && i >= 0 ? `<button class="icon-btn sm" type="button" data-act="qMove" data-v="${q.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="أعلى">▲</button><button class="icon-btn sm" type="button" data-act="qMove" data-v="${q.id}" data-d="1" ${i === n - 1 ? 'disabled' : ''} aria-label="أسفل">▼</button>` : ''}
    ${q.id && !q.archived && q.enabled ? `<button class="btn secondary sm" type="button" data-act="qToday" data-v="${q.id}">اعرضيه اليوم الآن</button>` : ''}
    ${q.id ? `<button class="btn ghost sm" type="button" data-act="${q.archived ? 'qRestore' : 'qDel'}" data-v="${q.id}">${q.archived ? 'استعادة' : 'حذف / أرشفة'}</button>` : ''}</div>
  ${q.id ? `<div class="tiny faint">استُخدم ${num(q.used)} مرة${q.lastUsed ? ' · آخر مرة ' + esc(fmtD(q.lastUsed)) : ''}</div>` : ''}</form>`;

// ════════ مشكاة management ════════
VIEWS.mishkah = async main => {
  SUB.mishkah ||= 'tasks';
  main.innerHTML = `<h1>إدارة مشكاة</h1><p class="small muted">المسابقة المشتركة: مهام بنقاط، المشاركات، الثنائيات، الترتيب.</p>
    ${subnav('mishkah', [['tasks', 'مهام المسابقة'], ['players', 'المشاركات'], ['pairs', 'الثنائيات'], ['rank', 'الترتيب والنتائج']])}<div id="sub"></div>`;
  const s = $('sub');
  if (SUB.mishkah === 'tasks') return templatesView(s, 'mishkah');
  if (SUB.mishkah === 'players') return playersView(s);
  if (SUB.mishkah === 'pairs') return pairsView(s);
  return rankView(s);
};
const avUrl = id => (CFG.avatars || []).find(a => a[0] === id)?.[1] || 'avatars/runner-grey.webp';
async function playersView(s) {
  const list = (await rpc('admin_players')).filter(p => p.role === 'player'); DATA.players = list;
  s.innerHTML = `<div class="row wrap" style="justify-content:space-between;margin-top:14px"><h2>كل الحسابات (${num(list.length)})</h2>
    <input class="input" id="pSearch" placeholder="بحث بالاسم" style="max-width:240px"></div>
    <p class="small muted">بيانات الحساب والمسابقة فقط. نسيت إحداهن كلمة المرور؟ «كلمة مرور جديدة» ثم أرسليها لها بنفسك.</p>
    <div class="table-wrap glass-light"><table><thead><tr><th></th><th>الاسم</th><th>مشكاة</th><th>النقاط</th><th>الثنائية</th><th>آخر نشاط</th><th></th></tr></thead><tbody id="pRows">${playerRows(list)}</tbody></table></div>`;
  $('pSearch').addEventListener('input', e => { const q = e.target.value.trim(); $('pRows').innerHTML = playerRows(list.filter(p => !q || p.name.includes(q) || p.username.includes(q))); });
}
const playerRows = list => list.map(p => `<tr class="${p.disabled ? 'off' : ''}"><td><img class="av-s" src="${esc(avUrl(p.avatar))}" alt=""></td>
  <td><b>${esc(p.name)}</b><div class="tiny faint" dir="ltr">@${esc(p.username)}</div></td>
  <td>${p.joined ? (p.mode === 'pair' ? 'ثنائي' : 'فردي') : '<span class="muted">لم تنضم</span>'}</td><td class="num">${num(p.points)}</td>
  <td>${p.pair ? `${esc(p.pair.with || '—')} <span class="tiny muted">${p.pair.status === 'confirmed' ? 'مؤكدة' : 'بانتظار'}</span>` : '—'}</td>
  <td class="tiny">${esc(p.lastActive ? fmtDT(p.lastActive) : '—')}</td>
  <td class="row"><button class="btn secondary sm" data-act="pwReset" data-v="${p.id}" data-n="${esc(p.name)}">كلمة مرور جديدة</button>
    <button class="btn ghost sm" data-act="disable" data-v="${p.id}" data-d="${p.disabled ? '0' : '1'}">${p.disabled ? 'تفعيل' : 'إيقاف'}</button>
    <button class="btn ghost sm danger" data-act="delPlayer" data-v="${p.id}" data-n="${esc(p.name)}">حذف</button></td></tr>`).join('') || '<tr><td colspan="7" class="center muted">لا يوجد.</td></tr>';
async function pairsView(s) {
  const list = await rpc('admin_pairs');
  s.innerHTML = `<h2 style="margin-top:14px">الثنائيات (${num(list.length)})</h2><p class="small muted">تُكوَّن الثنائيات بالرمز قبل بدء السباق فقط، ولكل واحدة حسابها الخاص. ترتيب الثنائية = متوسط نقاط الاثنتين.</p>
    <div class="stack">${list.map(p => `<div class="glass-light pad row wrap"><div class="row">${(p.members || []).map(m => `<img class="av-s" src="${esc(avUrl(m.avatar))}" alt="">`).join('')}</div>
      <div class="grow"><b>${(p.members || []).map(m => esc(m.name) + ` <span class="tiny muted">${num(m.points)}</span>`).join(' و ')}</b>
      <div class="tiny muted">${p.status === 'confirmed' ? 'مؤكدة · ' + esc(fmtDT(p.confirmedAt)) : `بانتظار${p.code ? ' · الرمز ' + esc(p.code) : ''}${p.requested ? ' · طلب من ' + esc(p.requested) : ''}`}</div></div>
      ${p.status === 'confirmed' ? `<b class="num">${num(Math.round((p.members || []).reduce((a, m) => a + m.points, 0) / Math.max(1, (p.members || []).length) * 10) / 10)}</b>` : ''}</div>`).join('') || '<div class="empty">لا توجد ثنائيات.</div>'}</div>`;
}
async function rankView(s) {
  const b = await rpc('race_board'), o = DATA.ov || await rpc('admin_overview');
  const rows = (b.rows || []).map(r => ({ name: r[1], avatar: r[2], points: r[3], pair: r[4], mode: r[5] }));
  s.innerHTML = `<div class="row wrap" style="justify-content:space-between;margin-top:14px"><h2>الترتيب الحالي</h2>
    <div class="row"><button class="btn secondary sm" data-act="csv">تنزيل CSV</button>
    ${o.config.finalized_at ? `<button class="btn ghost sm" data-act="finalize" data-v="0">إعادة فتح المسابقة</button>` : `<button class="btn sm" data-act="finalize" data-v="1">اعتماد النتائج النهائية</button>`}</div></div>
    <p class="small muted">${o.config.finalized_at ? 'اعتُمدت النتائج في ' + esc(fmtDT(o.config.finalized_at)) + '. قسم ديمة يبقى يعمل.' : 'الاعتماد يجمّد مهام مشكاة ويحفظ لقطة للترتيب؛ لا يمس أي تقدم شخصي في ديمة.'}</p>
    <div class="table-wrap glass-light"><table><thead><tr><th>#</th><th></th><th>الاسم</th><th>الطريقة</th><th>النقاط</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td class="num">${num(i + 1)}</td><td><img class="av-s" src="${esc(avUrl(r.avatar))}" alt=""></td><td>${esc(r.name)}</td><td>${r.pair ? 'ثنائي' : 'فردي'}</td><td class="num">${num(r.points)}</td></tr>`).join('') || '<tr><td colspan="5" class="center muted">لا يوجد مشاركات.</td></tr>'}</tbody></table></div>`;
  DATA.rankRows = rows;
}

// ════════ appearance & content: visual editor ════════
const TOKENS = [['--primary', 'اللون الرئيسي'], ['--primary-2', 'اللون الرئيسي الفاتح'], ['--accent', 'لون التمييز'], ['--text', 'النص'], ['--text-2', 'النص الثانوي'],
  ['--bg-1', 'الخلفية: الإضاءة الأولى'], ['--bg-2', 'الخلفية: الإضاءة الثانية'], ['--bg-3', 'الخلفية: التدرج (بداية)'], ['--bg-4', 'الخلفية: التدرج (وسط)'], ['--bg-5', 'الخلفية: التدرج (نهاية)'],
  ['--done', 'لون الإنجاز (البرتقالي)'], ['--pts', 'لون النقاط'], ['--track-1', 'المضمار 1'], ['--track-2', 'المضمار 2'], ['--track-head', 'رأس المضمار']];
// global design sliders (theme-independent → appearance.all); defaults = the approved design
const SLIDERS = [['--zoom', 'حجم النصوص والعناصر', 0.85, 1.2, 0.01, 1, '', v => Math.round(v * 100) + '٪'],
  ['--fw-title', 'سماكة العناوين', 500, 800, 100, 700, '', v => v],
  ['--radius', 'استدارة الحواف', 8, 34, 1, 22, 'px', v => v + 'px'],
  ['--gap', 'المسافات بين العناصر', 8, 28, 1, 16, 'px', v => v + 'px'],
  ['--blur', 'ضبابية الزجاج', 0, 40, 1, 20, 'px', v => v + 'px'],
  ['--dense', 'كثافة الزجاج (أقل شفافية)', 0, 80, 1, 0, '%', v => v + '٪']];
const IMAGES = [['orange', 'البرتقالة (السلسلة)', 'img/orange.webp', true], ['star', 'النجمة (نقاطي)', 'img/px-star.webp', true], ['medal', 'الميدالية (ترتيبي)', 'img/px-medal.webp', true]];
const avKey = id => 'av-' + String(id).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 27);
VIEWS.look = async main => {
  const site = await rpc('admin_site'); DATA.site = site;
  DATA.draft = { content: { ...(site.content?.draft || {}) }, appearance: JSON.parse(JSON.stringify(site.appearance?.draft || {})) };
  EDITOR.hist = [JSON.stringify(DATA.draft)]; EDITOR.plain = false;
  drawLook(main);
};
function drawLook(main) {
  const site = DATA.site, A = DATA.draft.appearance;
  const dirty = JSON.stringify(DATA.draft) !== JSON.stringify({ content: site.content?.published || {}, appearance: site.appearance?.published || {} });
  main.innerHTML = `<h1>المظهر والمحتوى</h1><p class="small muted">اضغطي على أي نص أو صورة عليها ✎ في المعاينة لتعديلها. التعديلات مسودة أولًا ولا تظهر للمشاركات إلا بعد «نشر». المظهر لا يغيّر أي قاعدة في اللعبة أو الأمان.</p>
    <div class="editor">
      <div class="ed-preview glass-light"><div class="row wrap ed-bar">
        <div class="seg sm-seg" data-n="4" data-i="${['dima', 'mishkah', 'profile', 'auth'].indexOf(EDITOR.screen || 'dima')}"><span class="seg-ind"></span>${[['dima', 'ديمة'], ['mishkah', 'مشكاة'], ['profile', 'الحساب'], ['auth', 'الدخول']].map(([k, l]) => `<button data-act="edScreen" data-v="${k}" aria-pressed="${(EDITOR.screen || 'dima') === k}">${l}</button>`).join('')}</div>
        <div class="seg sm-seg" data-n="2" data-i="${EDITOR.width === 390 ? 0 : 1}"><span class="seg-ind"></span><button data-act="edWidth" data-v="390" aria-pressed="${EDITOR.width === 390}">جوال</button><button data-act="edWidth" data-v="1100" aria-pressed="${EDITOR.width !== 390}">حاسوب</button></div>
        <div class="seg sm-seg" data-n="2" data-i="${EDITOR.theme === 'day' ? 0 : 1}"><span class="seg-ind"></span><button data-act="edTheme" data-v="day" aria-pressed="${EDITOR.theme === 'day'}">نهاري</button><button data-act="edTheme" data-v="night" aria-pressed="${EDITOR.theme === 'night'}">ليلي</button></div>
        <label class="chk"><input type="checkbox" id="edPlain" ${EDITOR.plain ? 'checked' : ''}> معاينة كمشاركة</label>
        <button class="btn ghost sm" data-act="edUndo" id="edUndo" ${EDITOR.hist.length > 1 ? '' : 'disabled'}>↶ تراجع</button></div>
        <div class="frame-box" style="--w:${EDITOR.width}px"><iframe id="pv" src="index.html?edit=1" title="معاينة"></iframe></div></div>
      <div class="ed-side">
        <section class="glass pad"><h2>العنصر المحدد</h2><div id="edField"><p class="small muted">اضغطي على نص أو صورة في المعاينة.</p></div></section>
        <section class="glass pad"><h2>الألوان والخلفية (${EDITOR.theme === 'day' ? 'النهاري' : 'الليلي'})</h2><div class="tokens">${TOKENS.map(([k, l]) => tokenRow(k, l)).join('')}</div>
          <button class="btn ghost sm" data-act="resetTokens">العودة للألوان الأصلية في هذا الوضع</button></section>
        <section class="glass pad"><h2>التصميم العام</h2><div class="stack">${SLIDERS.map(sliderRow).join('')}</div>
          <button class="btn ghost sm" data-act="resetAll">إرجاع القيم الأصلية</button></section>
        <section class="glass pad"><h2>الصور</h2><div class="stack" id="imgList">${IMAGES.map(([k, l, d]) => imgRow(k, l, d)).join('')}
          <details><summary class="small">صور الشخصيات</summary><div class="stack" style="margin-top:8px">${(CFG.avatars || []).map(a => imgRow(avKey(a[0]), 'شخصية', a[1])).join('')}</div></details></div></section>
        <section class="glass pad"><h2>الخط</h2><p class="tiny muted">ملف woff2 أو ttf أو otf (حتى 2 ميغابايت) — تأكدي أن رخصته تسمح باستخدامه على الويب.</p>
          <label class="btn secondary sm file">رفع ملف خط<input type="file" id="fontFile" accept=".woff2,.woff,.ttf,.otf" hidden></label>
          ${A.fontUrl ? `<p class="tiny">الخط الحالي في المسودة ✓ <button class="btn ghost sm" data-act="clearFont">إزالة</button></p>` : ''}</section>
        <section class="glass pad"><h2>النشر</h2>${dirty ? '<p class="note">في المسودة تعديلات لم تُنشر بعد.</p>' : '<p class="tiny muted">المسودة مطابقة للمنشور.</p>'}
          <div class="row wrap"><button class="btn secondary" data-act="saveDraft">حفظ المسودة</button><button class="btn" data-act="publish">نشر للجميع</button></div>
          <div class="row wrap" style="margin-top:8px"><button class="btn ghost sm" data-act="discardDraft">تجاهل المسودة (العودة للمنشور)</button><button class="btn ghost sm" data-act="resetOriginal">العودة للتصميم الأصلي المعتمد</button></div>
          <p class="tiny muted">آخر نشر: ${esc(fmtDT(site.content?.publishedAt || site.appearance?.publishedAt))}</p><div id="versions"></div></section>
      </div></div>`;
  loadVersions();
  $('fontFile').addEventListener('change', async ev => {
    const f = ev.target.files[0]; if (!f) return;
    try { A.fontUrl = await upload(f, 'fonts'); A.fontName = f.name.slice(0, 60); changed(); toast('رُفع الخط — احفظي المسودة'); } catch (e) { toast(errMsg(e), true); }
  });
  $('edPlain').addEventListener('change', e => { EDITOR.plain = e.target.checked; $('pv')?.contentWindow?.postMessage({ type: 'dima-plain', on: EDITOR.plain }, location.origin); });
}
const toHex = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : '';
function tokenRow(k, l) {
  const cur = DATA.draft.appearance?.[EDITOR.theme]?.[k] || '';
  let probe = $('tokProbe'); if (!probe) { probe = document.createElement('div'); probe.id = 'tokProbe'; probe.hidden = true; document.body.appendChild(probe); }
  probe.dataset.theme = EDITOR.theme;
  const def = getComputedStyle(probe).getPropertyValue(k).trim();
  return `<label class="token"><span>${l}</span><input type="color" data-token="${k}" value="${esc(toHex(cur) || toHex(def) || '#3f6fae')}">${cur ? '<i class="tiny">معدّل</i>' : ''}</label>`;
}
function sliderRow([k, l, min, max, step, def, unit, show]) {
  const cur = parseFloat(DATA.draft.appearance.all?.[k] ?? def);
  return `<label class="slider"><span class="row"><span class="grow small">${l}</span><b class="tiny" data-out="${k}">${show(cur)}</b></span>
    <input type="range" data-slider="${k}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${cur}"></label>`;
}
function imgRow(k, l, def) {
  const A = DATA.draft.appearance, url = A.images?.[k] || '', sc = IMAGES.some(x => x[0] === k && x[3]);
  const s = parseFloat(A.all?.['--s-' + k] ?? 1), o = parseFloat(A.all?.['--o-' + k] ?? 1);
  return `<div class="img-row glass-light pad" data-imgrow="${k}"><div class="row"><img src="${esc(url || def)}" alt="" class="px" style="height:44px;width:auto;max-width:64px;object-fit:contain">
      <span class="grow small">${esc(l)}${url ? ' <i class="tiny">(مستبدلة)</i>' : ''}</span>
      <label class="btn secondary sm file">استبدال<input type="file" data-imgfile="${k}" accept="image/png,image/webp,image/jpeg" hidden></label>
      ${url ? `<button class="btn ghost sm" data-act="imgReset" data-v="${k}">الأصلية</button>` : ''}</div>
    ${sc ? `<label class="slider"><span class="row"><span class="grow tiny">الحجم</span><b class="tiny" data-out="--s-${k}">${Math.round(s * 100)}٪</b></span><input type="range" data-slider="--s-${k}" data-unit="" min="0.5" max="1.6" step="0.05" value="${s}"></label>
      <label class="slider"><span class="row"><span class="grow tiny">الشفافية</span><b class="tiny" data-out="--o-${k}">${Math.round(o * 100)}٪</b></span><input type="range" data-slider="--o-${k}" data-unit="" min="0.2" max="1" step="0.05" value="${o}"></label>` : ''}</div>`;
}
// every change: refresh the preview and remember it for «تراجع» (one step per pause in typing/dragging)
function changed() {
  pushPreview();
  clearTimeout(EDITOR.histT);
  EDITOR.histT = setTimeout(() => { const s = JSON.stringify(DATA.draft); if (s !== EDITOR.hist.at(-1)) { EDITOR.hist.push(s); if (EDITOR.hist.length > 60) EDITOR.hist.shift(); } const u = $('edUndo'); if (u) u.disabled = EDITOR.hist.length < 2; }, 450);
}
function pushPreview() {
  const f = $('pv'); if (!f?.contentWindow) return;
  const scr = EDITOR.screen || 'dima';
  f.contentWindow.postMessage({ type: 'dima-content', content: DATA.draft.content }, location.origin);
  f.contentWindow.postMessage({ type: 'dima-appearance', appearance: DATA.draft.appearance }, location.origin);
  f.contentWindow.postMessage({ type: 'dima-plain', on: !!EDITOR.plain }, location.origin);
  f.contentWindow.postMessage({ type: 'dima-view', sec: scr === 'mishkah' ? 'mishkah' : 'dima', profile: scr === 'profile', auth: scr === 'auth', theme: EDITOR.theme, view: 'home' }, location.origin);
}
function editField(key, value) {
  EDITOR.key = key;
  if (key === '__quote') { $('edField').innerHTML = `<p class="small">الاقتباس يأتي من مكتبة الاقتباسات (ويمكن تغيير اقتباس اليوم فورًا من هناك).</p><button class="btn sm" data-act="goQuotes">فتح مكتبة الاقتباسات</button>`; return; }
  if (key.startsWith('__img:')) {
    const k = key.slice(6), im = IMAGES.find(x => x[0] === k);
    $('edField').innerHTML = im ? imgRow(k, im[1], im[2]) : '<p class="small muted">صورة غير معروفة.</p>';
    $('imgList')?.querySelector(`[data-imgrow="${k}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return;
  }
  const def = TEXTS[key] ?? '', cur = DATA.draft.content[key] ?? def;
  $('edField').innerHTML = `<div class="tiny faint" dir="ltr">${esc(key)}</div><textarea class="input" id="edText" rows="3" maxlength="400">${esc(cur)}</textarea>
    ${/\{\w+\}/.test(def) ? `<p class="tiny muted">احتفظي بالكلمات بين القوسين { } كما هي: ${esc((def.match(/\{\w+\}/g) || []).join(' '))}</p>` : ''}
    ${key === 'announce' ? '<p class="tiny muted">إعلان يظهر أعلى صفحة مشكاة. اتركيه فارغًا لإخفائه.</p>' : ''}
    <p class="tiny muted">الأصلي: ${esc(def || '(فارغ)')}</p><button class="btn ghost sm" data-act="resetText">إرجاع النص الأصلي</button>`;
  $('edText').addEventListener('input', e => { DATA.draft.content[key] = e.target.value; changed(); });
  $('edText').focus();
}
async function loadVersions() {
  const v = await rpc('admin_site_versions');
  if (!$('versions')) return;   // the tab was left before the list arrived
  $('versions').innerHTML = v.length ? `<h3 style="margin-top:12px">الإصدارات المنشورة</h3><div class="stack">${v.slice(0, 10).map(x => `<div class="row small"><span class="grow">${esc(fmtDT(x.at))} · ${esc(x.by || '')}${x.note ? ' · ' + esc(x.note) : ''}</span>
    <button class="btn ghost sm" data-act="restoreV" data-v="${x.id}">استعادة كمسودة</button></div>`).join('')}</div>` : '';
}
addEventListener('message', ev => {
  if (ev.origin !== location.origin) return;
  const m = ev.data || {};
  if (m.type === 'dima-ready') { TEXTS = m.texts || {}; pushPreview(); }
  if (m.type === 'dima-edit') editField(m.key, m.value);
});

// ════════ settings & recovery ════════
VIEWS.settings = async main => {
  const o = await rpc('admin_overview'); DATA.ov = o; const c = o.config;
  const [audit, errs, inv, ctls] = await Promise.all([rpc('admin_audit_log', { p_limit: 60 }), rpc('admin_errors'), rpc('admin_invites'), rpc('admin_controllers')]);
  const started = o.state !== 'pre';
  main.innerHTML = `<h1>الإعدادات والاستعادة</h1>
    <section class="glass pad"><h2>المواعيد</h2><form id="cf" class="form">
      <div class="grid2"><label>بداية السباق<input class="input" type="date" name="start_date" value="${esc(c.start_date)}" ${started ? 'disabled' : ''}></label>
      <label>آخر يوم تصدر فيه المهام (لتمديد اللعبة)<input class="input" type="date" name="last_release_date" value="${esc(c.last_release_date)}"></label></div>
      <label>المنطقة الزمنية<input class="input" name="timezone" value="${esc(c.timezone)}" dir="ltr" ${started ? 'disabled' : ''}></label>
      ${started ? '<p class="tiny muted">بدأ النشاط، لذلك أُقفلت البداية والمنطقة الزمنية حفاظًا على السجلات. يمكن التمديد في أي وقت دون فقدان أي سجل.</p>' : ''}
      <p class="tiny muted">مهلة الإكمال بعد آخر يوم تنتهي في ${esc(fmtDT(new Date(o.finalClose).toISOString()))}. ديمة ومشكاة تُجدولان كلٌّ بمهامها؛ يمكن أن تنتهي مشكاة وتبقى ديمة مستمرة.</p>
      <button class="btn sm" type="submit">حفظ المواعيد</button><div id="cfMsg"></div></form></section>
    <section class="glass pad"><h2>المضمار</h2>
      <p class="small muted">عدد النقاط اللازمة للوصول إلى خط النهاية في مشكاة. اتركيه فارغًا ليُحسب تلقائيًا من مجموع نقاط مهام مشكاة المجدولة حاليًا (الآن: ${num(CFG?.track?.auto ?? 0)}).</p>
      <form id="trf" class="row wrap"><input class="input" type="number" name="pts" min="1" max="100000" placeholder="تلقائي" value="${c.track_points ?? ''}" style="width:140px">
        <button class="btn sm" type="submit">حفظ</button><span class="small muted">خط النهاية الحالي: ${num(CFG?.track?.max ?? 0)} نقطة</span></form></section>
    <section class="glass pad"><h2>التسجيل</h2><div class="row wrap">${[['open', 'مفتوح'], ['invite', 'برمز دعوة'], ['closed', 'مغلق']].map(([k, l]) => `<button class="btn ${c.registration_mode === k ? '' : 'secondary'} sm" data-act="regMode" data-v="${k}">${l}</button>`).join('')}</div>
      ${c.registration_mode === 'invite' ? `<div class="row wrap" style="margin-top:10px"><input class="input" type="number" id="invN" value="1" min="1" max="50" style="width:90px"><input class="input" type="number" id="invU" value="30" min="1" max="500" style="width:90px">
        <button class="btn sm" data-act="mkInv">إنشاء رموز (العدد · مرات الاستخدام)</button></div>
        <div class="stack" style="margin-top:10px">${inv.filter(i => i.active).map(i => `<div class="row small"><code dir="ltr">${esc(i.code)}</code><span class="grow">متبقٍ ${num(i.uses_left)}</span><button class="btn ghost sm" data-act="rmInv" data-v="${esc(i.code)}">تعطيل</button></div>`).join('')}</div>` : ''}</section>
    <section class="glass pad"><h2>حسابات الإشراف</h2>
      <p class="small muted">كل حساب إشراف يدخل من رابط الإشراف نفسه باسمه وكلمة مروره. الرابط وحده لا يكفي للدخول.</p>
      <div class="stack">${ctls.map(a => `<div class="row wrap small"><b class="grow">${esc(a.name)}${a.me ? ' <span class="tiny muted">(أنتِ)</span>' : ''}${a.disabled ? ' <span class="tiny muted">· موقوف</span>' : ''}</b>
        <button class="btn ghost sm" data-act="ctlPw" data-v="${esc(a.id)}" data-n="${esc(a.name)}">${a.me ? 'تغيير كلمة مروري' : 'تعيين كلمة مرور'}</button>
        ${a.me ? '' : `<button class="btn ghost sm" data-act="ctlDis" data-v="${esc(a.id)}" data-d="${a.disabled ? '0' : '1'}">${a.disabled ? 'إعادة التفعيل' : 'إيقاف'}</button>`}</div>`).join('')}</div>
      <form id="ctlAdd" class="row wrap" style="margin-top:12px"><input class="input" name="n" placeholder="اسم جديد، مثل إشراف2" style="width:180px" autocomplete="off">
        <input class="input" name="p" type="password" placeholder="كلمة المرور (6 أحرف أو أكثر)" style="width:200px" autocomplete="new-password">
        <button class="btn sm" type="submit">إضافة حساب إشراف</button></form></section>
    <section class="glass pad"><h2>التشغيل</h2><div class="row wrap">
      <button class="btn ${c.paused_since ? '' : 'secondary'} sm" data-act="pause" data-v="${c.paused_since ? '0' : '1'}">${c.paused_since ? 'استئناف (تُمدَّد المواعيد المفتوحة)' : 'إيقاف مؤقت'}</button>
      <button class="btn ${c.maintenance ? '' : 'secondary'} sm" data-act="maint" data-v="${c.maintenance ? '0' : '1'}">${c.maintenance ? 'إنهاء الصيانة' : 'وضع الصيانة'}</button></div>
      <p class="tiny muted">الإيقاف المؤقت يوقف الحفظ في القسمين، وعند الاستئناف تُمدَّد كل مهمة مفتوحة بمدة التوقف.</p></section>
    <section class="glass pad"><h2>النسخ الاحتياطي والاستعادة</h2>
      <p class="small">لا شيء في هذه اللوحة يحذف حسابًا أو سجلًا أو نقاطًا. المهام التي صدرت تُوقف ولا تُحذف، والاقتباسات المستخدمة تُؤرشف، والإصدارات المنشورة للمظهر قابلة للاستعادة.</p>
      <p class="small muted">قاعدة البيانات على خطة Supabase المجانية: النسخ الاحتياطية اليومية التلقائية ليست ضمنها، لذلك يُنصح بتنزيل الترتيب (CSV) أسبوعيًا من «إدارة مشكاة ← الترتيب». التغييرات البنيوية تمر بملفات ترحيل محفوظة في المستودع.</p></section>
    <section class="glass pad danger-zone"><h2>حذف البيانات</h2>
      <p class="small">لا يُمكن التراجع عن هذه الأزرار. المهام والاقتباسات والمظهر والإعدادات وحسابات الإشراف لا تُحذف أبدًا.</p>
      <div class="stack"><div class="row wrap"><span class="grow small"><b>تصفير النتائج</b> — تُحذف كل الإنجازات والنقاط والسلاسل لكل المشاركات، وتبقى حساباتهن وشخصياتهن وثنائياتهن.</span>
        <button class="btn secondary sm danger" data-act="wipe" data-v="progress">تصفير النتائج</button></div>
      <div class="row wrap"><span class="grow small"><b>حذف جميع المشاركات</b> — تُحذف كل حسابات المشاركات مع كل بياناتهن، ويلزمهن التسجيل من جديد.</span>
        <button class="btn sm danger" data-act="wipe" data-v="players">حذف جميع المشاركات</button></div></div></section>
    <section class="glass pad"><h2>المشكلات التقنية</h2>${errs.length ? `<div class="stack small">${errs.slice(0, 20).map(e => `<div><span class="tiny muted">${esc(fmtDT(e.at))}</span> · ${esc(e.kind)} · <span dir="ltr">${esc(e.detail)}</span></div>`).join('')}</div>` : '<p class="small muted">لا توجد أخطاء مسجلة.</p>'}</section>
    <section class="glass pad"><h2>سجل الإشراف</h2><div class="stack small">${audit.map(a => `<div><span class="tiny muted">${esc(fmtDT(a.at))}</span> · ${esc(a.by || '—')} · ${esc(a.action)}</div>`).join('') || '<p class="muted">فارغ.</p>'}</div></section>`;
  $('ctlAdd').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, bt = f.querySelector('button'); bt.disabled = true;
    const n = f.n.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
    try { await rpc('admin_add_controller', { p_name: n, p_password: f.p.value }); toast('أُضيف حساب الإشراف «' + n + '». أرسلي له الرابط والاسم وكلمة المرور بنفسك.'); showTab('settings'); }
    catch (e) { bt.disabled = false; toast(errMsg(e), true); }
  });
  $('trf').addEventListener('submit', async ev => {
    ev.preventDefault(); const v = ev.target.pts.value.trim();
    try { await rpc('admin_set_track', { p_points: v ? +v : null }); CFG = await rpc('public_config'); toast('حُفظ طول المضمار'); showTab('settings'); } catch (e) { toast(errMsg(e), true); }
  });
  $('cf').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, p = { last_release_date: f.last_release_date.value };
    if (!started) { p.start_date = f.start_date.value; p.timezone = f.timezone.value.trim(); }
    if (!confirm('تأكيد تغيير المواعيد؟')) return;
    try { await rpc('admin_set_config', { p }); toast('حُفظت المواعيد'); CFG = await rpc('public_config'); showTab('settings'); } catch (e) { $('cfMsg').innerHTML = `<div class="note err">${esc(errMsg(e))}</div>`; }
  });
};

// ── modal ──
function modal(html) { closeModal(); const d = document.createElement('div'); d.className = 'sheet-bg'; d.id = 'modal'; d.innerHTML = `<div class="sheet glass-strong wide" role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(d); d.querySelector('input,select,textarea,button')?.focus(); }
function closeModal() { $('modal')?.remove(); }

// ── events ──
document.addEventListener('submit', async ev => {
  const f = ev.target;
  if (f.classList.contains('msg-row')) {
    ev.preventDefault();
    const p = { id: f.dataset.id, milestone: f.milestone.value, text: f.text.value, enabled: f.enabled.checked };
    try { await rpc('admin_save_message', { p }); toast('حُفظت الرسالة'); showTab(TAB); } catch (e) { toast(errMsg(e), true); }
  }
  if (f.classList.contains('quote-row')) {
    ev.preventDefault();
    const p = { id: f.dataset.id, text: f.text.value, author: f.author.value, scheduled_date: f.scheduled_date.value, show_author: f.show_author.checked, enabled: f.enabled.checked, archived: !!f.archived.value };
    if (!p.text.trim()) return toast('اكتبي نص الاقتباس', true);
    try { await rpc('admin_save_quote', { p }); toast('حُفظ الاقتباس'); showTab(TAB); } catch (e) { toast(/scheduled_date/.test(e.message) || /duplicate/.test(e.message) ? 'يوجد اقتباس آخر مجدول لهذا اليوم' : errMsg(e), true); }
  }
});
document.addEventListener('change', async ev => {
  if (ev.target.id === 'qShuf') {
    const on = ev.target.checked; ev.target.disabled = true;
    try { await rpc('admin_quote_shuffle', { p_on: on }); toast(on ? 'تم تفعيل الترتيب العشوائي — يبدأ من اقتباس الغد' : 'عاد الترتيب حسب القائمة — يبدأ من اقتباس الغد'); }
    catch (e) { ev.target.checked = !on; toast(errMsg(e), true); } finally { ev.target.disabled = false; }
    return;
  }
  const im = ev.target.dataset?.imgfile;
  if (im) {
    const f = ev.target.files[0]; if (!f) return;
    try { const u = await upload(f, 'images'); const A = DATA.draft.appearance; A.images ||= {}; A.images[im] = u; changed(); drawLook($('main')); toast('رُفعت الصورة — تظهر في المعاينة، احفظي أو انشري'); } catch (e) { toast(errMsg(e), true); }
    return;
  }
  const k = ev.target.dataset?.token; if (!k) return;
  const a = DATA.draft.appearance; a[EDITOR.theme] ||= {}; a[EDITOR.theme][k] = ev.target.value; changed();
});
document.addEventListener('input', ev => {
  const k = ev.target.dataset?.slider; if (!k) return;
  const A = DATA.draft.appearance; A.all ||= {}; A.all[k] = ev.target.value + (ev.target.dataset.unit || '');
  const sl = SLIDERS.find(x => x[0] === k), v = parseFloat(ev.target.value);
  document.querySelectorAll(`[data-out="${k}"]`).forEach(o => o.textContent = sl ? sl[7](v) : Math.round(v * 100) + '٪');
  document.querySelectorAll(`[data-slider="${k}"]`).forEach(o => { if (o !== ev.target) o.value = ev.target.value; });
  changed();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
document.addEventListener('click', async e => {
  if (e.target.id === 'modal') return closeModal();
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const v = b.dataset.v, act = b.dataset.act;
  const go = async (fn, ok) => { b.disabled = true; try { await fn(); if (ok) toast(ok); } catch (er) { toast(errMsg(er), true); } finally { b.disabled = false; } };
  switch (act) {
    case 'logout': await sb.auth.signOut({ scope: 'local' }); return ctlKey() ? renderLogin() : renderNotFound();
    case 'tab': return showTab(v);
    case 'sub': SUB[b.dataset.k] = v; return showTab(TAB);
    case 'closeModal': return closeModal();
    case 'editTpl': return tplForm(b.dataset.sec, v);
    case 'delTpl': if (!confirm('تأكيد؟ المهام التي صدرت تُوقف فقط وتبقى سجلاتها.')) return;
      return go(async () => { const r = await rpc('admin_delete_template', { p_id: +v }); closeModal(); toast(r === 'stopped' ? 'أُوقفت المهمة (السجلات محفوظة)' : 'حُذفت المهمة'); showTab(TAB); });
    case 'purgeTpl': {
      const typed = prompt(`حذف «${b.dataset.n}» نهائيًا؟\nتختفي من قوائم كل المشاركات (اليوم والسابق والقادم)، وتُحذف إنجازاتهن عليها، وتُخصم نقاطها في مشكاة.\nلا يمكن التراجع. للتأكيد اكتبي كلمة: احذف`);
      if (typed == null) return; if (typed.trim() !== 'احذف') return toast('لم يُحذف شيء: كلمة التأكيد غير صحيحة', true);
      return go(async () => { await rpc('admin_purge_template', { p_id: +v, p_confirm: 'احذف' }); closeModal(); toast('حُذفت المهمة نهائيًا'); showTab(TAB); });
    }
    case 'editAch': return achForm(v);
    case 'delAch': if (!confirm('تأكيد؟ الإنجاز الذي حصلت عليه مشاركات يُخفى فقط.')) return;
      return go(async () => { const r = await rpc('admin_delete_achievement', { p_id: +v }); closeModal(); toast(r === 'hidden' ? 'أُخفي الإنجاز' : 'حُذف الإنجاز'); showTab(TAB); });
    case 'delMsg': return go(async () => { await rpc('admin_delete_message', { p_id: +v }); showTab(TAB); }, 'حُذفت');
    case 'qDel': if (!confirm('حذف الاقتباس؟ إن كان قد ظهر من قبل فسيُؤرشف.')) return;
      return go(async () => { const r = await rpc('admin_delete_quote', { p_id: +v }); toast(r === 'archived' ? 'أُرشف' : 'حُذف'); showTab(TAB); });
    case 'qRestore': return go(async () => { const q = DATA.quotes.find(x => x.id === +v); await rpc('admin_save_quote', { p: { ...q, id: q.id, archived: false, enabled: true } }); showTab(TAB); }, 'استُعيد');
    case 'qMove': return go(async () => {
      const ids = DATA.quotes.filter(q => !q.archived).map(q => q.id), i = ids.indexOf(+v), j = i + +b.dataset.d;
      [ids[i], ids[j]] = [ids[j], ids[i]]; await rpc('admin_reorder_quotes', { p_ids: ids }); showTab(TAB);
    });
    case 'qBulk': return go(async () => {
      const lines = $('qBulk').value.split('\n').map(s => s.trim()).filter(Boolean);
      for (const l of lines) { const [text, author] = l.split('|').map(s => s.trim()); await rpc('admin_save_quote', { p: { text, author: author || '', show_author: true, enabled: true } }); }
      showTab(TAB); toast(`أُضيف ${num(lines.length)} اقتباس`);
    });
    case 'qToday': if (!confirm('جعل هذا الاقتباس اقتباس اليوم فورًا؟ يبقى ثابتًا حتى نهاية اليوم. (إن كان اقتباس آخر مجدولًا لليوم يُلغى جدوله ويبقى في المكتبة)')) return;
      return go(async () => { await rpc('admin_quote_today', { p_id: +v }); showTab(TAB); }, 'صار اقتباس اليوم — يظهر للمشاركات عند التحديث التالي');
    case 'schedPrev': return go(async () => {
      const sec = b.dataset.sec, from = $('spFrom').value, n = +$('spDays').value || 14;
      const days = await rpc('admin_schedule_preview', { p_section: sec, p_from: from, p_days: n });
      $('spOut').innerHTML = days.length ? `<div class="stack" style="margin-top:10px">${days.map(d => `<div class="glass-light pad"><b>${esc(fmtD(d.day))}</b>
        <ul class="small" style="margin:6px 0 0;padding-inline-start:18px">${d.tasks.map(x => `<li>${esc(x.title)} <span class="tiny muted">· ${esc(KIND[x.kind].split(' (')[0])}${sec === 'mishkah' ? ' · ' + num(x.points) + '/' + num(x.late_points) + ' نقطة' : x.optional ? ' · اختيارية' : ''}${x.kind !== 'daily' ? ' · حتى ' + esc(fmtDT(x.closes)) : ''}</span></li>`).join('')}</ul></div>`).join('')}</div>`
        : '<p class="small muted" style="margin-top:8px">لا توجد مهام مجدولة في هذه الفترة.</p>';
    });
    case 'qPreview': return go(async () => {
      const d = $('qpDay').value; if (!d) return;
      const q = await rpc('admin_quote_preview', { p_day: d });
      $('qpOut').innerHTML = `<div class="quote-card glass" style="margin:10px 0"><div class="label-top">${esc(fmtD(d))}</div>${q ? `<blockquote class="quote">${esc(q.text)}</blockquote>${q.author ? `<div class="src">${esc(q.author)}</div>` : ''}` : '<p class="muted">لا يوجد اقتباس — سيُخفى القسم.</p>'}</div>`;
    });
    case 'pwReset': {
      const pw = prompt(`كلمة مرور جديدة لـ ${b.dataset.n} (6 أحرف على الأقل):`); if (!pw) return;
      return go(() => rpc('admin_set_password', { p_id: v, p_password: pw }), 'تم تعيين كلمة المرور. أرسليها لها بنفسك.');
    }
    case 'ctlPw': {
      const pw = prompt(`كلمة مرور جديدة لـ ${b.dataset.n} (6 أحرف على الأقل):`); if (!pw) return;
      return go(() => rpc('admin_controller_password', { p_id: v, p_password: pw }), 'تم تغيير كلمة المرور.');
    }
    case 'ctlDis': if (!confirm(b.dataset.d === '1' ? 'إيقاف حساب الإشراف هذا؟' : 'إعادة تفعيل حساب الإشراف؟')) return;
      return go(async () => { await rpc('admin_controller_disabled', { p_id: v, p_disabled: b.dataset.d === '1' }); showTab(TAB); });
    case 'delPlayer': if (!confirm(`حذف حساب «${b.dataset.n}» نهائيًا مع كل نقاطها وإنجازاتها؟ لا يمكن التراجع. (إن كانت في ثنائي تبقى ثنائيتها بنقاطها ويمكنها تكوين ثنائي جديد)`)) return;
      return go(async () => { await rpc('admin_delete_player', { p_id: v }); showTab(TAB); }, 'حُذف الحساب');
    case 'wipe': {
      const msg = v === 'players' ? 'سيُحذف كل حساب مشاركة مع كل بياناته، ويلزم الجميع التسجيل من جديد.' : 'ستُحذف كل الإنجازات والنقاط والسلاسل لكل المشاركات (تبقى الحسابات).';
      const typed = prompt(msg + '\nلا يمكن التراجع. للتأكيد اكتبي كلمة: احذف'); if (typed == null) return;
      if (typed.trim() !== 'احذف') return toast('لم يُحذف شيء: كلمة التأكيد غير صحيحة', true);
      return go(async () => { const r = await rpc('admin_wipe', { p_scope: v, p_confirm: 'احذف' }); toast(v === 'players' ? `حُذفت ${num(r.players)} حسابات` : `صُفّرت نتائج ${num(r.players)} مشاركة`); showTab(TAB); });
    }
    case 'disable': if (!confirm(b.dataset.d === '1' ? 'إيقاف هذا الحساب؟ (لا يُحذف شيء)' : 'إعادة تفعيل الحساب؟')) return;
      return go(async () => { await rpc('admin_set_disabled', { p_id: v, p_disabled: b.dataset.d === '1' }); showTab(TAB); });
    case 'finalize': if (!confirm(v === '1' ? 'اعتماد النتائج النهائية لمشكاة؟ لن يمكن إنجاز مهام مشكاة بعدها.' : 'إعادة فتح مشكاة؟')) return;
      return go(async () => { await rpc('admin_finalize', { p_on: v === '1' }); showTab(TAB); }, 'تم');
    case 'csv': {
      const rows = [['rank', 'name', 'mode', 'points'], ...(DATA.rankRows || []).map((r, i) => [i + 1, r.name, r.pair ? 'pair' : 'individual', r.points])];
      const blob = new Blob(['\ufeff' + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mishkah-ranking.csv'; a.click(); return;
    }
    case 'regMode': return go(async () => { await rpc('admin_set_config', { p: { registration_mode: v } }); showTab(TAB); }, 'تم');
    case 'mkInv': return go(async () => { await rpc('admin_create_invites', { p_count: +$('invN').value, p_uses: +$('invU').value }); showTab(TAB); }, 'أُنشئت الرموز');
    case 'rmInv': return go(async () => { await rpc('admin_disable_invite', { p_code: v }); showTab(TAB); });
    case 'pause': if (!confirm(v === '1' ? 'إيقاف الموقع مؤقتًا؟' : 'استئناف الموقع؟')) return; return go(async () => { await rpc('admin_pause', { p_on: v === '1' }); showTab(TAB); }, 'تم');
    case 'maint': return go(async () => { await rpc('admin_set_config', { p: { maintenance: v === '1' } }); showTab(TAB); }, 'تم');
    // visual editor
    case 'edScreen': EDITOR.screen = v; b.parentElement.dataset.i = ['dima', 'mishkah', 'profile', 'auth'].indexOf(v); b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); return pushPreview();
    case 'edWidth': EDITOR.width = +v; return drawLook($('main'));
    case 'edTheme': EDITOR.theme = v; return drawLook($('main'));
    case 'resetText': delete DATA.draft.content[EDITOR.key]; editField(EDITOR.key); return changed();
    case 'resetTokens': delete DATA.draft.appearance[EDITOR.theme]; changed(); return drawLook($('main'));
    case 'resetAll': { const al = DATA.draft.appearance.all || {}; SLIDERS.forEach(([k]) => delete al[k]); changed(); return drawLook($('main')); }
    case 'imgReset': { const A = DATA.draft.appearance; if (A.images) delete A.images[v]; if (A.all) { delete A.all['--s-' + v]; delete A.all['--o-' + v]; } changed(); return drawLook($('main')); }
    case 'edUndo': if (EDITOR.hist.length < 2) return; clearTimeout(EDITOR.histT); EDITOR.hist.pop(); DATA.draft = JSON.parse(EDITOR.hist.at(-1)); drawLook($('main')); return toast('تم التراجع');
    case 'discardDraft': if (!confirm('تجاهل كل تعديلات المسودة والعودة إلى ما هو منشور حاليًا؟')) return;
      return go(async () => { const s = DATA.site; DATA.draft = { content: { ...(s.content?.published || {}) }, appearance: JSON.parse(JSON.stringify(s.appearance?.published || {})) };
        await rpc('admin_save_site', { p_key: 'content', p_draft: DATA.draft.content }); await rpc('admin_save_site', { p_key: 'appearance', p_draft: DATA.draft.appearance }); changed(); drawLook($('main')); }, 'عادت المسودة إلى المنشور');
    case 'resetOriginal': if (!confirm('وضع التصميم والنصوص الأصلية المعتمدة في المسودة؟ لن يتغير شيء عند المشاركات حتى تضغطي «نشر»، ويمكن التراجع.')) return;
      DATA.draft = { content: {}, appearance: {} }; changed(); drawLook($('main')); return toast('التصميم الأصلي في المسودة — انشري لاعتماده');
    case 'clearFont': delete DATA.draft.appearance.fontUrl; delete DATA.draft.appearance.fontName; changed(); return toast('أُزيل الخط من المسودة');
    case 'goQuotes': TAB = 'dima'; SUB.dima = 'quotes'; return showTab('dima');
    case 'saveDraft': return go(async () => { await rpc('admin_save_site', { p_key: 'content', p_draft: DATA.draft.content }); await rpc('admin_save_site', { p_key: 'appearance', p_draft: DATA.draft.appearance }); }, 'حُفظت المسودة');
    case 'publish': {
      if (!confirm('نشر المسودة لكل المشاركات الآن؟')) return;
      return go(async () => {
        await rpc('admin_save_site', { p_key: 'content', p_draft: DATA.draft.content }); await rpc('admin_save_site', { p_key: 'appearance', p_draft: DATA.draft.appearance });
        await rpc('admin_publish_site', { p_note: '' }); DATA.site = await rpc('admin_site'); drawLook($('main'));
      }, 'نُشر — يظهر للمشاركات خلال دقائق');
    }
    case 'restoreV': if (!confirm('وضع هذا الإصدار في المسودة؟ (لن يُنشر حتى تضغطي «نشر»)')) return;
      return go(async () => { await rpc('admin_restore_site', { p_id: +v }); VIEWS.look($('main')); }, 'استُعيد إلى المسودة');
  }
});
boot();
})();
