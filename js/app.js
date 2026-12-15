/* ════════════════════════════════════════════════════════════════════
   DIMA (جدول ديمة) — player app. Plain JS, no build step.
   All rules (points, deadlines, streaks, achievements, pairs) are enforced by the
   database RPCs; this file only shows state and sends the player's actions.
   ════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';

// ── texts (every visible sentence; the controller can override any key via site_config.content) ──
const TXT = {
  small: 'جدول', big: 'ديمة',
  quote: 'فَاسْتَبِقُوا الْخَيْرَاتِ', quoteSrc: 'البقرة ١٤٨',
  login: 'دخول', signup: 'حساب جديد', username: 'اسم المستخدم', password: 'كلمة المرور', password2: 'أعيدي كتابة كلمة المرور',
  invite: 'رمز الدعوة', loginBtn: 'ادخلي', signupBtn: 'أنشئي حسابك', regClosed: 'التسجيل مغلق حاليًا.',
  pwHint: '٦ أحرف على الأقل. احفظيها جيدًا؛ لا يوجد بريد لاسترجاعها، والإشراف يستطيع إعادة تعيينها.',
  pwMismatch: 'كلمتا المرور غير متطابقتين',
  modeTitle: 'كيف ستتسابقين؟', modeInd: 'فردية', modeIndD: 'تتقدمين في السباق وحدك.',
  modePair: 'ثنائي', modePairD: 'تتسابقين مع شريكة في مسار واحد، وكل واحدة تتقدم بنقاطها.',
  pairsLockedNote: 'تكوين الثنائيات متاح قبل بدء السباق فقط.',
  pairTitle: 'شريكتك في السباق', createPair: 'أنشئي ثنائيًا', createPairD: 'تحصلين على رمز تشاركينه مع شريكتك.',
  joinPair: 'انضمي بالرمز', joinPairD: 'أدخلي الرمز الذي أرسلته شريكتك.', codeLabel: 'رمز الثنائي', check: 'تحقّقي',
  shareCode: 'أرسلي هذا الرمز لشريكتك', copy: 'نسخ', copied: 'نُسخ الرمز', newCode: 'رمز جديد', cancelPair: 'إلغاء الثنائي',
  waitingPartner: 'بانتظار انضمام شريكتك…', requestFrom: '{name} تطلب الانضمام إليك', accept: 'قبول', decline: 'رفض',
  sendRequest: 'إرسال طلب الانضمام', waitingAccept: 'أُرسل طلبك. بانتظار موافقة {name}…', withdraw: 'سحب الطلب',
  codeOf: 'ثنائي مع {name}', codeBusyNote: 'هناك طلب آخر على هذا الرمز الآن.',
  continueLater: 'متابعة الآن، وأكمل الثنائي لاحقًا', back: 'رجوع', next: 'التالي', done: 'تم',
  avatarTitle: 'اختاري شخصيتك', nameTitle: 'اختاري اسمًا لشخصيتك', nameHint: 'يظهر هذا الاسم في السباق للجميع.', start: 'ابدئي',
  pairLocked: 'بدأ السباق، فأصبحت الثنائيات مقفلة. ستتسابقين فرديًا.',
  hello: 'أهلًا {name}', day: 'اليوم {d} من {n}', week: 'الأسبوع {w}',
  points: 'نقطة', streak: 'أيام متتالية', rank: 'الترتيب',
  pending: 'من الأمس', closesTonight: 'يُغلق الليلة بعد', todayHabits: 'عادات اليوم', weekly: 'تحدي الأسبوع', bonus: 'مكافأة',
  closesIn: 'يُغلق بعد', closed: 'مغلقة', completed: 'منجزة', missed: 'فاتت', unsaved: 'غير محفوظ', saving: 'جارٍ الحفظ…',
  noTasks: 'لا توجد مهام لهذا اليوم.', dayOf: 'مهام {date}', readOnly: 'سجلّ للعرض فقط',
  preTitle: 'يبدأ السباق بعد', preNote: 'جهّزي شخصيتك وشريكتك؛ تظهر المهام عند البداية.',
  graceNote: 'انتهت أيام السباق. يمكنك إكمال المهام المفتوحة حتى {date}.',
  endNote: 'انتهى السباق! شكرًا لمشاركتك، وتقبّل الله منا ومنكِ.',
  pausedNote: 'السباق متوقف مؤقتًا. ستُمدَّد المواعيد عند الاستئناف.', maintNote: 'الموقع في صيانة قصيرة. يمكنك التصفح، والحفظ متوقف مؤقتًا.',
  partner: 'شريكتك', partnerToday: 'اليوم: {n} من {m}',
  raceNear: 'من حولك في السباق', seeRace: 'السباق كاملًا',
  tabAll: 'الكل', tabInd: 'الفرديات', tabPairs: 'الثنائيات', search: 'ابحثي عن اسم', findMe: 'أين أنا؟',
  start_: 'البداية', finish: 'النهاية', weekN: 'أسبوع {n}', avgPts: 'متوسط', noOne: 'لا يوجد أحد بعد.',
  achTitle: 'الإنجازات', achLocked: 'مقفل', achSoon: 'تُضاف الإنجازات قريبًا.', unlockedOn: 'حصلتِ عليه في {date}',
  profile: 'ملفي', editProfile: 'تعديل الاسم والشخصية', save: 'حفظ', theme: 'المظهر', night: 'ليلي', dayMode: 'نهاري',
  logout: 'تسجيل الخروج', longest: 'أطول سلسلة', tasksDone: 'مهام منجزة', successDays: 'أيام مكتملة',
  modeLabel: 'طريقة المشاركة', switchToPair: 'التحويل إلى ثنائي', switchToInd: 'التحويل إلى فردية',
  offline: 'لا يوجد اتصال — ستُحفظ تغييراتك عند عودة الإنترنت', unsavedN: '{n} تغييرات بانتظار الحفظ',
  newAch: 'إنجاز جديد!', adminTitle: 'حساب الإشراف', adminNote: 'لوحة التحكم الجديدة قيد الإعداد وستكون هنا.',
  navHome: 'الرئيسية', navRace: 'السباق', navAch: 'الإنجازات', navProfile: 'ملفي',
  loadFail: 'تعذّر الاتصال بالخادم.', retry: 'إعادة المحاولة'
};
const ERR = {
  invalid_credentials: 'اسم المستخدم أو كلمة المرور غير صحيحة', weak_password: 'كلمة المرور من ٦ إلى ٧٢ حرفًا',
  username_taken: 'هذا الاسم مستخدم، اختاري اسمًا آخر', invalid_username: 'الاسم من ٢ إلى ٢٤ حرفًا، بلا رموز خاصة',
  registration_closed: 'التسجيل مغلق حاليًا', invite_invalid: 'رمز الدعوة غير صالح', try_later: 'ضغط كبير الآن، حاولي بعد دقيقة',
  pairs_locked: 'أُغلق تكوين الثنائيات بعد بدء السباق', already_in_pair: 'أنتِ في ثنائي بالفعل', request_pending: 'لديك طلب انضمام قيد الانتظار',
  code_invalid: 'الرمز غير صحيح', code_used: 'هذا الرمز لم يعد صالحًا', code_cancelled: 'أُلغي هذا الرمز', code_busy: 'هناك طلب آخر على هذا الرمز، حاولي لاحقًا',
  own_code: 'هذا رمزك أنتِ', no_pending_pair: 'لا يوجد ثنائي قيد الانتظار', no_request: 'لا يوجد طلب', pair_full: 'الثنائي مكتمل',
  partner_already_paired: 'انضمّت هذه اللاعبة إلى ثنائي آخر', leave_pair_first: 'ألغي الثنائي أولًا', no_avatar: 'هذه الشخصية غير متاحة',
  maintenance: 'الموقع في صيانة قصيرة، حاولي بعد قليل', game_paused: 'السباق متوقف مؤقتًا', game_finalized: 'انتهى السباق',
  task_not_found: 'المهمة غير موجودة', task_not_open: 'لم تُفتح هذه المهمة بعد', task_closed: 'أُغلقت هذه المهمة',
  account_disabled: 'هذا الحساب موقوف، تواصلي مع الإشراف', no_profile: 'الحساب غير موجود', network: 'تعذّر الاتصال. تحقّقي من الإنترنت'
};

// ── setup ──
const CONF = window.RACE_CONFIG || {};
const app = document.getElementById('app');
if (!CONF.url || !window.supabase) { app.innerHTML = '<div class="loading">' + TXT.loadFail + '</div>'; return; }
const sb = window.supabase.createClient(CONF.url, CONF.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'dima-auth' } });

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = new Intl.NumberFormat('ar-EG');
const num = n => NF.format(n);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let CFG = null, S = null, BOARD = null, TASKS = [], SKEW = 0;
let TAB = 'home', SEL = null, WEEK = 0, RACE_TAB = 'all', SEARCH = '', AUTH_TAB = 'login';
let ONB = {}, PAIRUI = {}, lastV = null, lastStateAt = 0, lastCfgAt = 0, lastInteract = Date.now(), netState = 'on';
let QUEUE = {}; const BUSY = new Set();
const t = (k, v) => { let s = CFG?.site?.content?.[k] ?? TXT[k] ?? k; if (v) s = s.replace(/\{(\w+)\}/g, (m, x) => v[x] ?? m); return s; };

const ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  race: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
  ach: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  check: '<path d="M5 12.5 10 17 19 7"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  right: '<path d="m9 6 6 6-6 6"/>', left: '<path d="m15 6-6 6 6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'
};
const svg = (k, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICON[k]}</svg>`;

// ── time (server time; device clocks can't cheat) ──
const now = () => Date.now() + SKEW;
let DF = null;
const tz = () => CFG?.game?.tz || 'Africa/Cairo';
const gameDate = ms => (DF ||= new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit' })).format(new Date(ms));
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);
const fmtDate = d => new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
const fmtWd = d => new Intl.DateTimeFormat('ar-EG', { weekday: 'short', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
const fmtWhen = ms => new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: tz() }).format(new Date(ms));
function fmtLeft(ms) {
  ms = Math.max(0, ms); const s = Math.floor(ms / 1000), d = Math.floor(s / 86400);
  if (d >= 2) return num(d) + ' أيام';
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return [h, m, ss].map(x => num(x).padStart(2, num(0))).join(':');
}
const today = () => S?.today || gameDate(now());

// ── server calls ──
const isNet = e => !e?.code && /fetch|network|load failed|timeout/i.test(e?.message || '') || !navigator.onLine;
function errMsg(e) {
  if (!e) return ''; if (isNet(e)) return ERR.network;
  const m = String(e.message || e);
  if (/invalid login credentials/i.test(m)) return ERR.invalid_credentials;
  const k = Object.keys(ERR).find(k => m.includes(k)); return k ? ERR[k] : 'حدث خطأ غير متوقع';
}
async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args || {});
  if (error) { if (isNet(error)) setNet('off'); throw error; }
  if (netState === 'off') setNet('on');
  return data;
}
let errCount = 0;
function report(kind, detail) { if (errCount++ < 5 && S) sb.rpc('log_client_error', { p_kind: kind, p_detail: String(detail).slice(0, 300) }).then(() => {}, () => {}); }
addEventListener('error', e => report('js', (e.message || '') + ' @' + (e.lineno || '')));
addEventListener('unhandledrejection', e => report('promise', e.reason?.message || e.reason));

async function loadConfig() {
  CFG = await rpc('public_config'); lastCfgAt = Date.now(); DF = null;
  SKEW = CFG.now - Date.now();
}
async function loadState() {
  S = await rpc('my_state'); lastStateAt = Date.now(); SKEW = S.now - Date.now();
  if (S.me.role !== 'admin') {
    QUEUE = JSON.parse(localStorage.getItem('dima-q-' + S.me.id) || '{}');
    TASKS = (S.tasks || []).map(r => ({ id: r[0], kind: r[1], date: r[2], opens: r[3], closes: r[4], title: r[5], desc: r[6], icon: r[7], points: r[8], sort: r[9], done: r[10] }));
    for (const tk of TASKS) if (tk.id in QUEUE) { if (QUEUE[tk.id] === tk.done) delete QUEUE[tk.id]; else { tk.done = QUEUE[tk.id]; tk.unsaved = true; } }
    saveQueue();
    if (!SEL || SEL > today()) SEL = clampSel(today());
  }
}
async function loadBoard() { BOARD = await rpc('race_board'); lastV = BOARD.v; }
const saveQueue = () => { if (S?.me) localStorage.setItem('dima-q-' + S.me.id, JSON.stringify(QUEUE)); };
const qCount = () => Object.keys(QUEUE).length;

// ── boot ──
async function boot() {
  try {
    await loadConfig();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return renderAuth();
    await enter();
  } catch (e) { renderFail(e); }
}
async function enter() {
  try { await loadState(); }
  catch (e) {
    if (/no_profile|account_disabled|JWT|jwt/.test(e.message || '')) { await sb.auth.signOut(); renderAuth(/account_disabled/.test(e.message) ? errMsg(e) : ''); return; }
    throw e;
  }
  if (S.me.role === 'admin') return renderAdmin();
  if (needsOnboarding()) return renderOnboarding();
  try { await loadBoard(); } catch (e) { /* board shows when it arrives */ }
  render(); flushQueue();
}
function renderFail(e) {
  app.innerHTML = `<div class="loading"><div class="center"><p>${esc(t('loadFail'))}<br><span class="small muted">${esc(errMsg(e))}</span></p>
    <button class="btn" data-act="reload">${esc(t('retry'))}</button></div></div>`;
}

// ── auth ──
function brand() {
  return `<h1 class="brand-title"><span class="small-word">${esc(t('small'))}</span>
    <img class="big-word night" src="img/dima-title-night.webp" alt="${esc(t('big'))}" width="706" height="325">
    <img class="big-word day" src="img/dima-title-day.webp" alt="" width="706" height="325"></h1>`;
}
function renderAuth(msg = '') {
  const reg = CFG?.game?.registration || 'open';
  const isUp = AUTH_TAB === 'signup';
  app.innerHTML = `<div class="auth"><div class="auth-box">${brand()}
    <div class="seg" role="group"><button data-act="authtab" data-v="login" aria-pressed="${!isUp}">${esc(t('login'))}</button>
      <button data-act="authtab" data-v="signup" aria-pressed="${isUp}">${esc(t('signup'))}</button></div>
    ${isUp && reg === 'closed' ? `<div class="note err">${esc(t('regClosed'))}</div>` : `
    <form id="authForm" novalidate>
      <div class="field"><label class="label" for="fName">${esc(t('username'))}</label>
        <input class="input" id="fName" autocomplete="username" maxlength="24" required></div>
      <div class="field"><label class="label" for="fPw">${esc(t('password'))}</label>
        <input class="input" id="fPw" type="password" autocomplete="${isUp ? 'new-password' : 'current-password'}" maxlength="72" required></div>
      ${isUp ? `<div class="field"><label class="label" for="fPw2">${esc(t('password2'))}</label>
        <input class="input" id="fPw2" type="password" autocomplete="new-password" maxlength="72" required>
        <div class="tiny faint" style="margin-top:6px">${esc(t('pwHint'))}</div></div>
        ${reg === 'invite' ? `<div class="field"><label class="label" for="fCode">${esc(t('invite'))}</label>
        <input class="input" id="fCode" autocomplete="off" maxlength="12" dir="ltr" style="text-transform:uppercase"></div>` : ''}` : ''}
      <button class="btn block" type="submit">${esc(isUp ? t('signupBtn') : t('loginBtn'))}</button>
      <div id="authMsg" role="alert">${msg ? `<div class="note err">${esc(msg)}</div>` : ''}</div>
    </form>`}
    <div class="logos"><img src="img/logo-crescent.webp" alt="أُهبة"><img src="img/logo-ishraq.webp" alt="إشراق ٤"></div>
  </div></div>`;
  document.getElementById('authForm')?.addEventListener('submit', onAuth);
}
async function onAuth(ev) {
  ev.preventDefault();
  const f = ev.target, btn = f.querySelector('button[type=submit]'), out = document.getElementById('authMsg');
  const name = f.fName.value.trim(), pw = f.fPw.value;
  const fail = m => { out.innerHTML = `<div class="note err">${esc(m)}</div>`; btn.disabled = false; };
  if (!name || !pw) return fail(ERR.invalid_credentials);
  btn.disabled = true;
  try {
    if (AUTH_TAB === 'signup') {
      if (pw !== f.fPw2.value) return fail(t('pwMismatch'));
      await rpc('sign_up', { p_name: name, p_password: pw, p_code: f.fCode ? f.fCode.value.trim() : null });
    }
    const em = await rpc('login_email', { p_name: name });
    const { error } = await sb.auth.signInWithPassword({ email: em, password: pw });
    if (error) throw error;
    app.innerHTML = '<div class="loading">جارٍ التحميل…</div>';
    await enter();
  } catch (e) { fail(errMsg(e)); }
}

// ── onboarding: mode → pair → avatar → name ──
const needsOnboarding = () => !S.me.onboarded || !S.me.avatar || !S.me.mode || ONB.active;
function onbStep() {
  if (!S.me.mode || ONB.forceMode) return 'mode';
  if (S.me.mode === 'pair' && S.state === 'pre' && S.pair?.status !== 'confirmed' && !ONB.skipPair) return 'pair';
  if (!ONB.avatarPicked) return 'avatar';
  return 'name';
}
function renderOnboarding() {
  ONB.active = true;
  const step = onbStep(), order = ['mode', 'pair', 'avatar', 'name'], idx = order.indexOf(step);
  let body = '';
  if (step === 'mode') {
    const pre = S.state === 'pre';
    body = `<h1 class="center" style="margin-bottom:18px">${esc(t('modeTitle'))}</h1>
      <button class="choice" data-act="mode" data-v="individual" aria-pressed="${S.me.mode === 'individual'}"><b>${esc(t('modeInd'))}</b><span class="small muted">${esc(t('modeIndD'))}</span></button>
      <button class="choice" data-act="mode" data-v="pair" aria-pressed="${S.me.mode === 'pair'}" ${pre ? '' : 'disabled'}><b>${esc(t('modePair'))}</b><span class="small muted">${esc(pre ? t('modePairD') : t('pairsLockedNote'))}</span></button>`;
  } else if (step === 'pair') {
    body = `<h1 class="center" style="margin-bottom:18px">${esc(t('pairTitle'))}</h1>${pairPanel()}
      <div class="row wrap" style="justify-content:space-between;margin-top:18px">
        ${!S.pair && !S.outgoing ? `<button class="btn ghost sm" data-act="onbBack">${esc(t('back'))}</button>` : '<span></span>'}
        <button class="btn secondary sm" data-act="skipPair">${esc(t('continueLater'))}</button></div>`;
  } else if (step === 'avatar') {
    body = `<h1 class="center" style="margin-bottom:18px">${esc(t('avatarTitle'))}</h1>${avatarGrid(ONB.avatar || S.me.avatar)}
      <button class="btn block" style="margin-top:18px" data-act="avatarNext" ${(ONB.avatar || S.me.avatar) ? '' : 'disabled'}>${esc(t('next'))}</button>`;
  } else {
    body = `<div class="center" style="margin-bottom:12px"><img class="av" src="${esc(avUrl(ONB.avatar || S.me.avatar))}" alt="" style="height:120px"></div>
      <h1 class="center">${esc(t('nameTitle'))}</h1><p class="center small muted" style="margin-top:4px">${esc(t('nameHint'))}</p>
      <form id="nameForm"><input class="input" id="fDisp" maxlength="24" value="${esc(S.me.name)}" required>
      <div class="row" style="margin-top:16px"><button type="button" class="btn ghost" data-act="nameBack">${esc(t('back'))}</button>
      <button class="btn grow" type="submit">${esc(t('start'))}</button></div><div id="onbMsg"></div></form>`;
  }
  const steps = order.filter(s => s !== 'pair' || S.me.mode === 'pair').map((s, i) => `<i class="${order.indexOf(s) <= idx ? 'on' : ''}"></i>`).join('');
  app.innerHTML = `<div class="auth"><div class="auth-box" style="max-width:460px"><div class="steps">${steps}</div>${body}<div id="onbErr"></div></div></div>`;
  bindPairForm();
  document.getElementById('nameForm')?.addEventListener('submit', async ev => {
    ev.preventDefault(); const b = ev.target.querySelector('[type=submit]'); b.disabled = true;
    try {
      await rpc('set_profile', { p_display_name: ev.target.fDisp.value, p_avatar: ONB.avatar || S.me.avatar, p_mode: null });
      ONB = {}; await loadState(); await loadBoard().catch(() => {}); TAB = 'home'; render();
    } catch (e) { b.disabled = false; showErr('onbMsg', e); }
  });
}
function showErr(id, e) { const el = document.getElementById(id); if (el) el.innerHTML = `<div class="note err">${esc(typeof e === 'string' ? e : errMsg(e))}</div>`; else toast(errMsg(e)); }
const AVS = () => (CFG?.avatars || []).map(a => ({ id: a[0], url: a[1], enabled: a[2] }));
const avUrl = id => AVS().find(a => a.id === id)?.url || 'avatars/runner-grey.webp';
function avatarGrid(sel) {
  return `<div class="avatars" role="radiogroup">${AVS().filter(a => a.enabled || a.id === sel).map(a =>
    `<button class="avatar-btn" data-act="pickAv" data-v="${esc(a.id)}" aria-pressed="${a.id === sel}" aria-label="شخصية"><img class="av" src="${esc(a.url)}" alt=""></button>`).join('')}</div>`;
}

// pair panel (used in onboarding and profile)
function pairPanel() {
  const P = S.pair, O = S.outgoing, pre = S.state === 'pre';
  if (P?.status === 'confirmed') {
    return `<div class="card center"><div class="pair-av">${P.members.map(m => `<img class="av" src="${esc(avUrl(m.avatar))}" alt="">`).join('')}</div>
      <b>${P.members.map(m => esc(m.name)).join(' و ')}</b></div>`;
  }
  if (!pre) return `<div class="note">${esc(t('pairLocked'))}</div>`;
  if (P?.status === 'pending' && P.mine) {
    return `<div class="card stack">
      <p class="center small muted" style="margin:0">${esc(t('shareCode'))}</p><div class="code-box">${esc(P.code || '······')}</div>
      <div class="row" style="justify-content:center"><button class="btn sm" data-act="copyCode" data-v="${esc(P.code || '')}">${esc(t('copy'))}</button>
        <button class="btn secondary sm" data-act="regen">${esc(t('newCode'))}</button><button class="btn ghost sm" data-act="cancelPair">${esc(t('cancelPair'))}</button></div>
      ${P.request ? `<div class="card row" style="background:var(--selected)"><img class="av" src="${esc(avUrl(P.request.avatar))}" alt="" style="height:52px">
          <div class="grow"><b>${esc(t('requestFrom', { name: P.request.name }))}</b></div>
          <button class="btn sm" data-act="answer" data-v="1">${esc(t('accept'))}</button><button class="btn secondary sm" data-act="answer" data-v="0">${esc(t('decline'))}</button></div>`
        : `<p class="center small muted" style="margin:0">${esc(t('waitingPartner'))}</p>`}<div id="pairErr"></div></div>`;
  }
  if (O) {
    return `<div class="card center stack"><img class="av" src="${esc(avUrl(O.avatar))}" alt="" style="height:80px">
      <p style="margin:0">${esc(t('waitingAccept', { name: O.name }))}</p><div><button class="btn secondary sm" data-act="withdraw">${esc(t('withdraw'))}</button></div><div id="pairErr"></div></div>`;
  }
  const L = PAIRUI.lookup;
  return `<button class="choice" data-act="createPair"><b>${esc(t('createPair'))}</b><span class="small muted">${esc(t('createPairD'))}</span></button>
    <div class="choice" style="cursor:default"><b>${esc(t('joinPair'))}</b><span class="small muted">${esc(t('joinPairD'))}</span>
      <form id="joinForm" class="row" style="margin-top:10px"><input class="input grow" id="fJoin" maxlength="6" dir="ltr" autocomplete="off" placeholder="ABC234" value="${esc(PAIRUI.code || '')}" style="text-transform:uppercase;letter-spacing:.15em;text-align:center">
        <button class="btn sm" type="submit">${esc(t('check'))}</button></form>
      ${L ? `<div class="row" style="margin-top:12px"><img class="av" src="${esc(avUrl(L.avatar))}" alt="" style="height:52px"><div class="grow"><b>${esc(t('codeOf', { name: L.name }))}</b>
        ${L.busy ? `<div class="tiny muted">${esc(t('codeBusyNote'))}</div>` : ''}</div>
        <button class="btn sm" data-act="requestJoin" ${L.busy ? 'disabled' : ''}>${esc(t('sendRequest'))}</button></div>` : ''}</div><div id="pairErr"></div>`;
}
function bindPairForm() {
  document.getElementById('joinForm')?.addEventListener('submit', async ev => {
    ev.preventDefault(); const code = ev.target.fJoin.value.trim().toUpperCase(); PAIRUI.code = code;
    try { PAIRUI.lookup = await rpc('lookup_invite', { p_code: code }); rerender(); } catch (e) { PAIRUI.lookup = null; rerender(); showErr('pairErr', e); }
  });
}
function rerender() { if (needsOnboarding()) renderOnboarding(); else render(); }

// ── main shell ──
function render() {
  if (!S) return;
  if (S.me.role === 'admin') return renderAdmin();
  if (needsOnboarding()) return renderOnboarding();
  const keepScroll = scrollY;
  const nav = [['home', 'navHome'], ['race', 'navRace'], ['ach', 'navAch'], ['user', 'navProfile']];
  const tabIcon = { home: 'home', race: 'race', ach: 'ach', user: 'user' };
  app.innerHTML = `<nav class="nav" aria-label="التنقل">${nav.map(([k, l]) =>
      `<button data-act="tab" data-v="${k}" ${TAB === k ? 'aria-current="page"' : ''}>${svg(tabIcon[k])}<span>${esc(t(l))}</span></button>`).join('')}</nav>
    <div class="app">${topBar()}${banners()}<div id="view">${TAB === 'home' ? viewHome() : TAB === 'race' ? viewRace() : TAB === 'ach' ? viewAch() : viewProfile()}</div></div>`;
  bindPairForm();
  if (TAB === 'race') bindRace();
  scrollTo(0, keepScroll);
}
function topBar() {
  const n = qCount();
  return `<header class="top"><div class="me-av"><img class="av" src="${esc(avUrl(S.me.avatar))}" alt=""></div>
    <div class="grow"><h1 style="font-size:18px">${esc(t('hello', { name: S.me.name }))}</h1>
      <div class="tiny muted row" style="gap:6px"><span class="status-dot ${netState === 'off' ? 'off' : n ? 'sync' : ''}"></span>
      ${netState === 'off' ? esc(t('offline')) : n ? `<span class="unsaved-badge">${esc(t('unsavedN', { n: num(n) }))}</span>` : esc(dayLine())}</div></div>
    <button class="theme" data-act="theme" aria-label="${esc(t('theme'))}">${svg(document.documentElement.dataset.theme === 'day' ? 'moon' : 'sun')}</button></header>`;
}
function dayLine() {
  const g = CFG.game, d = dayDiff(today(), g.start);
  if (d < 0) return fmtDate(g.start);
  const n = dayDiff(g.last, g.start) + 1;
  return t('day', { d: num(Math.min(d + 1, n)), n: num(n) }) + ' · ' + t('week', { w: num(Math.floor(Math.min(d, n - 1) / 7) + 1) });
}
function banners() {
  const out = [];
  if (CFG.game.maintenance) out.push(t('maintNote'));
  else if (CFG.game.paused) out.push(t('pausedNote'));
  if (S.state === 'grace') out.push(t('graceNote', { date: fmtWhen(CFG.game.finalClose) }));
  if (S.state === 'completed' || S.state === 'finalized') out.push(t('endNote'));
  return out.map(m => `<div class="banner">${esc(m)}</div>`).join('');
}

// ── home ──
function viewHome() {
  const me = myRank();
  let h = `<section class="card hero"><div class="quote">«${esc(quoteText())}»</div><div class="tiny faint">${esc(t('quoteSrc'))}</div>
    <div class="stats"><div class="stat"><b data-bump="pts">${num(S.points)}</b><span>${esc(t('points'))}</span></div>
      <div class="stat"><b data-bump="streak"><img class="px" src="img/orange.webp" alt=""> ${num(S.streak.cur)}</b><span>${esc(t('streak'))}</span></div>
      <div class="stat"><b>${me ? num(me) : '—'}</b><span>${esc(t('rank'))}</span></div></div></section>`;
  if (S.state === 'pre') {
    h += `<section class="card center" style="margin-top:var(--gap)"><h2>${esc(t('preTitle'))}</h2><div class="pre-count" data-cd-big="${dayStartMs(CFG.game.start)}">${bigCountdown(dayStartMs(CFG.game.start) - now())}</div>
      <p class="small muted" style="margin:12px 0 0">${esc(t('preNote'))}</p></section>`;
    if (S.me.mode === 'pair' && S.pair?.status !== 'confirmed') h += `<div class="section-title"><h2>${esc(t('pairTitle'))}</h2></div>${pairPanel()}`;
  }
  h += partnerCard();
  if (S.state !== 'pre') h += calendar() + taskSections();
  h += miniRace();
  return h;
}
function quoteText() {
  const qs = CFG?.site?.quotes?.items;
  if (Array.isArray(qs) && qs.length) { const d = Math.max(0, dayDiff(today(), CFG.game.start)); return qs[d % qs.length].text || t('quote'); }
  return t('quote');
}
const dayStartMs = d => {   // midnight of game date d in the game timezone
  let guess = Date.parse(d + 'T00:00:00Z');
  for (let i = 0; i < 3; i++) { const off = Date.parse(new Date(guess).toLocaleString('en-US', { timeZone: tz() }) + ' UTC') - guess; guess = Date.parse(d + 'T00:00:00Z') - off; }
  return guess;
};
function bigCountdown(ms) {
  ms = Math.max(0, ms); const s = Math.floor(ms / 1000);
  const parts = [[Math.floor(s / 86400), 'يوم'], [Math.floor(s % 86400 / 3600), 'ساعة'], [Math.floor(s % 3600 / 60), 'دقيقة']];
  return parts.map(([v, l]) => `<div><b>${num(v)}</b><span class="tiny muted">${l}</span></div>`).join('');
}
function partnerCard() {
  const P = S.pair; if (P?.status !== 'confirmed') return '';
  const p = P.members.find(m => m.id !== S.me.id); if (!p) return '';
  const m = TASKS.filter(x => x.kind === 'daily' && x.date === today()).length;
  return `<section class="card row" style="margin-top:var(--gap)"><img class="av" src="${esc(avUrl(p.avatar))}" alt="" style="height:60px">
    <div class="grow"><div class="tiny muted">${esc(t('partner'))}</div><b>${esc(p.name)}</b>
      ${m ? `<div class="tiny muted">${esc(t('partnerToday', { n: num(p.today), m: num(m) }))}</div>` : ''}</div>
    <div class="center"><b class="num" style="font-size:20px">${num(p.points)}</b><div class="tiny muted">${esc(t('points'))}</div></div></section>`;
}

// calendar strip: game weeks, history only (future days disabled)
function clampSel(d) { const g = CFG.game; const last = addDays(g.last, 0); if (d < g.start) return g.start; if (d > last) return last; return d; }
function calendar() {
  const g = CFG.game, td = today();
  const wk = Math.floor(Math.max(0, dayDiff(SEL, g.start)) / 7), ws = addDays(g.start, wk * 7);
  const maxWk = Math.floor(Math.max(0, dayDiff(clampSel(td), g.start)) / 7);
  let days = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i), inGame = d >= g.start && d <= g.last, future = d > td;
    const dl = TASKS.filter(x => x.kind === 'daily' && x.date === d), dn = dl.filter(x => x.done).length;
    const closed = dl.length && dl.every(x => now() >= x.closes);
    const dot = !dl.length ? '' : dn === dl.length ? 'all' : dn ? 'part' : closed ? 'miss' : '';
    days += `<button class="cal-day" data-act="sel" data-v="${d}" aria-pressed="${d === SEL}" ${!inGame || future ? 'disabled' : ''} aria-label="${esc(fmtDate(d))}">
      <span class="tiny">${esc(fmtWd(d))}</span><b>${num(+d.slice(8))}</b><i class="dot ${dot}"></i></button>`;
  }
  return `<div class="section-title"><h2>${esc(t('week', { w: num(wk + 1) }))}</h2><span class="tiny muted">${esc(fmtDate(SEL))}</span></div>
    <div class="cal"><button class="cal-nav" data-act="wk" data-v="-1" aria-label="الأسبوع السابق" ${wk ? '' : 'disabled'}>${svg('right')}</button>
    <div class="cal-days">${days}</div><button class="cal-nav" data-act="wk" data-v="1" aria-label="الأسبوع التالي" ${wk < maxWk ? '' : 'disabled'}>${svg('left')}</button></div>`;
}
function taskState(x) {
  const n = now();
  if (n < x.opens) return 'upcoming';
  if (n < x.closes) return x.done ? 'completed' : (x.kind === 'daily' && x.date < today() ? 'pending' : 'active');
  return x.done ? 'archived-done' : 'archived-missed';
}
const sortT = (a, b) => a.sort - b.sort || a.id - b.id;
function taskSections() {
  const td = today(), n = now(); let h = '';
  const sec = (title, list, extra = '') => list.length ? `<div class="section-title"><h2>${esc(title)}</h2>${extra}</div><div class="tasks">${list.sort(sortT).map(taskRow).join('')}</div>` : '';
  if (SEL === td || SEL === clampSel(td) && td > CFG.game.last) {
    const pend = TASKS.filter(x => x.kind === 'daily' && x.date < td && n < x.closes && n >= x.opens);
    if (pend.length) h += sec(t('pending'), pend, `<span class="tiny">${esc(t('closesTonight'))} <span class="countdown" data-cd="${Math.min(...pend.map(x => x.closes))}">${fmtLeft(Math.min(...pend.map(x => x.closes)) - n)}</span></span>`);
    h += sec(t('todayHabits'), TASKS.filter(x => x.kind === 'daily' && x.date === td));
    h += sec(t('weekly'), TASKS.filter(x => x.kind === 'weekly' && n >= x.opens && n < x.closes));
    h += sec(t('bonus'), TASKS.filter(x => x.kind === 'bonus' && n >= x.opens && n < x.closes));
  } else {
    h += sec(t('dayOf', { date: fmtDate(SEL) }), TASKS.filter(x => x.kind === 'daily' && x.date === SEL), `<span class="tiny faint">${esc(t('readOnly'))}</span>`);
    h += sec(t('weekly'), TASKS.filter(x => x.kind === 'weekly' && x.date <= SEL && SEL < addDays(x.date, 7)));
    h += sec(t('bonus'), TASKS.filter(x => x.kind === 'bonus' && x.date === SEL));
  }
  return h || `<div class="empty" style="margin-top:var(--gap)">${esc(t('noTasks'))}</div>`;
}
function taskRow(x) {
  const st = taskState(x), open = st === 'active' || st === 'pending' || st === 'completed';
  const blocked = CFG.game.paused || CFG.game.maintenance || S.state === 'finalized';
  const cls = ['task', x.kind, st === 'completed' || st === 'archived-done' ? 'done' : '', st === 'pending' ? 'pending' : '', st.startsWith('archived') ? 'archived' : '', x.unsaved ? 'unsaved' : ''].join(' ');
  const meta = [];
  if (st.startsWith('archived')) meta.push(esc(st === 'archived-done' ? t('completed') : t('missed')));
  else if (x.kind !== 'daily') meta.push(`${esc(t('closesIn'))} <span class="countdown" data-cd="${x.closes}">${fmtLeft(x.closes - now())}</span>`);
  if (x.unsaved) meta.push(`<span class="unsaved-badge">${BUSY.has(x.id) ? esc(t('saving')) : esc(t('unsaved'))}</span>`);
  const ctl = open && !blocked
    ? `<button class="check" role="checkbox" aria-checked="${x.done}" data-act="toggle" data-v="${x.id}" aria-label="${esc(x.title)}">${svg('check', 'stroke-width="3"')}</button>`
    : st === 'archived-done' || (x.done && blocked) ? `<span class="check" role="img" aria-checked="true" aria-label="${esc(t('completed'))}">${svg('check', 'stroke-width="3"')}</span>`
    : `<span class="lock" aria-label="${esc(t('closed'))}">${svg('lock')}</span>`;
  return `<div class="${cls}" data-task="${x.id}">${ctl}<div class="body"><div class="title">${esc(x.title)}</div>
    ${x.desc ? `<div class="desc">${esc(x.desc)}</div>` : ''}${meta.length ? `<div class="meta">${meta.join(' · ')}</div>` : ''}</div>
    <div class="pts">+${num(x.points)}</div></div>`;
}

// ── race ──
const rowsOf = () => (BOARD?.rows || []).map(r => ({ id: r[0], name: r[1], avatar: r[2], points: r[3], pair: r[4], mode: r[5] }));
function units(tab) {
  const rows = rowsOf(), pairs = new Map(), out = [];
  for (const r of rows) {
    if (r.pair) { if (!pairs.has(r.pair)) { const u = { key: r.pair, pair: true, members: [] }; pairs.set(r.pair, u); out.push(u); } pairs.get(r.pair).members.push(r); }
    else out.push({ key: r.id, pair: false, members: [r] });
  }
  for (const u of out) u.score = u.members.reduce((s, m) => s + m.points, 0) / u.members.length;
  const list = out.filter(u => tab === 'all' || (tab === 'pairs') === u.pair);
  return ranked(list.sort((a, b) => b.score - a.score));
}
function ranked(list) { let r = 0, prev = null; list.forEach((u, i) => { if (u.score !== prev) { r = i + 1; prev = u.score; } u.rank = r; }); return list; }
function playerRanks() { return ranked(rowsOf().map(r => ({ ...r, score: r.points })).sort((a, b) => b.score - a.score)); }
function myRank() { return playerRanks().find(r => r.id === S.me.id)?.rank; }
const isMine = u => u.members.some(m => m.id === S.me.id);
function lanesHtml(list, withCheckpoints) {
  const max = Math.max(1, CFG.track?.max || 1);
  const pct = p => Math.min(100, p / max * 100).toFixed(2);
  const cps = withCheckpoints ? (CFG.track?.weeks || []).slice(0, -1).map((w, i) => `<div class="checkpoint" style="right:${pct(w)}%" title="${esc(t('weekN', { n: num(i + 1) }))}"><span>${num(i + 1)}</span></div>`).join('') : '';
  return `<div class="lanes">${cps}${list.map(u => `<div class="lane ${u.pair ? 'pair' : ''} ${isMine(u) ? 'mine' : ''}" data-unit="${esc(u.key)}">
    ${u.members.map((m, i) => `<div class="runner ${m.id === S.me.id ? 'me' : ''} ${u.pair && i === 0 ? 'top' : ''} ${m.points / max < .5 ? 'ahead' : 'behind'}" style="right:${pct(m.points)}%" title="${esc(m.name)} · ${num(m.points)}">
      <img class="av" src="${esc(avUrl(m.avatar))}" alt="" loading="lazy"><span class="tag">${esc(m.name)}</span></div>`).join('')}</div>`).join('')}</div>`;
}
function trackHtml(list, cls = '') {
  return `<div class="track-wrap ${cls}"><div class="track-scroll"><div class="track"><div class="startline" title="${esc(t('start_'))}"></div><div class="finish" title="${esc(t('finish'))}"></div>
    ${lanesHtml(list, !cls)}</div></div></div>`;
}
function miniRace() {
  if (!BOARD) return '';
  const list = units('all'), i = list.findIndex(isMine);
  if (i < 0) return '';
  const near = list.slice(Math.max(0, i - 2), i + 3);
  return `<div class="section-title"><h2>${esc(t('raceNear'))}</h2><button class="btn ghost sm" data-act="tab" data-v="race">${esc(t('seeRace'))}</button></div>${trackHtml(near, 'mini')}`;
}
function viewRace() {
  if (!BOARD) return `<div class="loading">جارٍ التحميل…</div>`;
  const list = units(RACE_TAB);
  const tabs = [['all', 'tabAll'], ['ind', 'tabInd'], ['pairs', 'tabPairs']];
  const board = RACE_TAB === 'pairs' ? list : RACE_TAB === 'all' ? playerRanks() : list.map(u => ({ ...u.members[0], rank: u.rank, score: u.score }));
  const q = SEARCH.trim();
  const partnerId = S.pair?.status === 'confirmed' ? S.pair.members.find(m => m.id !== S.me.id)?.id : null;
  const rowsH = board.filter(r => !q || (r.members ? r.members.some(m => m.name.includes(q)) : r.name.includes(q))).map(r => {
    if (r.members) {   // pair entry
      const mine = isMine(r);
      return `<div class="board-row ${mine ? 'me' : ''}" data-row="${esc(r.key)}"><div class="rank">${num(r.rank)}</div>
        <div class="avs">${r.members.map(m => `<img class="av" src="${esc(avUrl(m.avatar))}" alt="">`).join('')}</div>
        <div class="grow"><b>${r.members.map(m => esc(m.name)).join(' و ')}</b><div class="tiny muted">${r.members.map(m => num(m.points)).join(' · ')}</div></div>
        <div class="center"><div class="score">${num(Math.round(r.score * 10) / 10)}</div><div class="tiny muted">${esc(t('avgPts'))}</div></div></div>`;
    }
    return `<div class="board-row ${r.id === S.me.id ? 'me' : r.id === partnerId ? 'partner' : ''}" data-row="${esc(r.id)}"><div class="rank">${num(r.rank)}</div>
      <img class="av" src="${esc(avUrl(r.avatar))}" alt=""><div class="grow"><b>${esc(r.name)}</b></div><div class="score">${num(r.points ?? r.score)}</div></div>`;
  }).join('');
  return `<div class="tabs seg" role="tablist" style="margin-bottom:12px">${tabs.map(([k, l]) => `<button role="tab" data-act="rtab" data-v="${k}" aria-pressed="${RACE_TAB === k}">${esc(t(l))}</button>`).join('')}</div>
    ${list.length ? trackHtml(list) : `<div class="empty">${esc(t('noOne'))}</div>`}
    <div class="search"><input class="input grow" id="raceSearch" placeholder="${esc(t('search'))}" value="${esc(SEARCH)}" maxlength="24">
      <button class="btn secondary" data-act="findMe">${esc(t('findMe'))}</button></div>
    <div class="board">${rowsH || `<div class="empty">${esc(t('noOne'))}</div>`}</div>`;
}
function bindRace() {
  const inp = document.getElementById('raceSearch');
  inp?.addEventListener('input', () => { SEARCH = inp.value; const pos = inp.selectionStart; render(); const n = document.getElementById('raceSearch'); n.focus(); n.setSelectionRange(pos, pos); });
}
function findMe() {
  const lane = app.querySelector('.track-scroll .lane.mine'), sc = app.querySelector('.track-scroll');
  if (lane && sc) { sc.scrollTo({ top: lane.offsetTop - sc.clientHeight / 2 + lane.offsetHeight / 2, behavior: reduced() ? 'auto' : 'smooth' }); lane.classList.add('flash'); }
  const pid = S.pair?.status === 'confirmed' ? S.pair.id : null;
  const row = app.querySelector(`.board-row[data-row="${CSS.escape(RACE_TAB === 'pairs' && pid ? pid : S.me.id)}"]`);
  if (row) { setTimeout(() => row.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }), 350); row.classList.add('flash'); }
}

// ── achievements ──
function achProgress(a) {
  const done = TASKS.filter(x => x.done);
  const v = { first_task: done.length ? 1 : 0, streak: S.streak.longest, total_tasks: done.length, total_points: S.points,
    weekly_count: done.filter(x => x.kind === 'weekly').length, bonus_count: done.filter(x => x.kind === 'bonus').length }[a.condition];
  return v == null ? null : Math.min(1, v / Math.max(1, a.condition === 'first_task' ? 1 : a.threshold));
}
function viewAch() {
  const list = S.achievements || [];
  if (!list.length) return `<div class="empty">${esc(t('achSoon'))}</div>`;
  return `<div class="section-title" style="margin-top:6px"><h2>${esc(t('achTitle'))}</h2><span class="chip">${num(list.filter(a => a.unlockedAt).length)} / ${num(list.length)}</span></div>
    <div class="ach-grid">${list.map(a => {
      const p = a.unlockedAt ? null : achProgress(a);
      return `<button class="ach ${a.unlockedAt ? '' : 'locked'}" data-act="ach" data-v="${a.id}">
        <div class="art">${a.image ? `<img src="${esc(a.image)}" alt="" class="px">` : '<div class="placeholder"></div>'}</div>
        <b>${esc(a.name)}</b><div class="tiny muted">${esc(a.unlockedAt ? fmtWhen(Date.parse(a.unlockedAt)) : (a.hint || t('achLocked')))}</div>
        ${p != null ? `<div class="progress" style="margin-top:8px"><i style="width:${(p * 100).toFixed(0)}%"></i></div>` : ''}</button>`;
    }).join('')}</div>`;
}
function achSheet(id) {
  const a = (S.achievements || []).find(x => x.id === +id); if (!a) return;
  sheet(`<div class="ach-sheet-art">${a.image ? `<img src="${esc(a.image)}" alt="" class="px" style="${a.unlockedAt ? '' : 'filter:grayscale(1) brightness(.3)'}">` : '<div class="placeholder"></div>'}</div>
    <h2 class="center">${esc(a.name)}</h2><p class="center muted">${esc(a.description || a.hint || '')}</p>
    <p class="center small">${esc(a.unlockedAt ? t('unlockedOn', { date: fmtWhen(Date.parse(a.unlockedAt)) }) : t('achLocked'))}</p>
    <button class="btn block" data-act="closeSheet">${esc(t('done'))}</button>`);
}

// ── profile ──
function viewProfile() {
  const done = TASKS.filter(x => x.done).length, th = document.documentElement.dataset.theme || 'night', pre = S.state === 'pre';
  return `<section class="card center"><img class="av" src="${esc(avUrl(S.me.avatar))}" alt="" style="height:130px"><h1>${esc(S.me.name)}</h1>
      <div class="tiny faint" dir="ltr">@${esc(S.me.username)}</div>
      <button class="btn secondary sm" style="margin-top:12px" data-act="editProfile">${esc(t('editProfile'))}</button></section>
    <div class="stats" style="margin-top:var(--gap)"><div class="stat"><b>${num(S.streak.longest)}</b><span>${esc(t('longest'))}</span></div>
      <div class="stat"><b>${num(done)}</b><span>${esc(t('tasksDone'))}</span></div><div class="stat"><b>${num(S.streak.success)}</b><span>${esc(t('successDays'))}</span></div></div>
    <div class="section-title"><h2>${esc(t('modeLabel'))}</h2><span class="chip">${esc(S.me.mode === 'pair' ? t('modePair') : t('modeInd'))}</span></div>
    ${S.me.mode === 'pair' ? pairPanel() : ''}
    ${pre && !S.pair && !S.outgoing ? `<button class="btn secondary sm" style="margin-top:10px" data-act="switchMode" data-v="${S.me.mode === 'pair' ? 'individual' : 'pair'}">${esc(S.me.mode === 'pair' ? t('switchToInd') : t('switchToPair'))}</button>` : ''}
    <div class="section-title"><h2>${esc(t('theme'))}</h2></div>
    <div class="seg"><button data-act="setTheme" data-v="night" aria-pressed="${th === 'night'}">${esc(t('night'))}</button><button data-act="setTheme" data-v="day" aria-pressed="${th === 'day'}">${esc(t('dayMode'))}</button></div>
    <button class="btn ghost block" style="margin-top:20px" data-act="logout">${esc(t('logout'))}</button>
    <div class="logos"><img src="img/logo-crescent.webp" alt="أُهبة"><img src="img/logo-ishraq.webp" alt="إشراق ٤"></div>`;
}
function editProfile() {
  ONB.editAv = S.me.avatar;
  sheet(`<h2 style="margin-bottom:12px">${esc(t('editProfile'))}</h2><form id="profForm"><label class="label" for="fPName">${esc(t('nameTitle'))}</label>
    <input class="input" id="fPName" maxlength="24" value="${esc(S.me.name)}"><div style="margin:14px 0" id="profAv">${avatarGrid(S.me.avatar)}</div>
    <div class="row"><button type="button" class="btn ghost" data-act="closeSheet">${esc(t('back'))}</button><button class="btn grow" type="submit">${esc(t('save'))}</button></div><div id="profErr"></div></form>`);
  document.getElementById('profForm').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = ev.target.querySelector('[type=submit]'); b.disabled = true;
    try {
      await rpc('set_profile', { p_display_name: ev.target.fPName.value, p_avatar: ONB.editAv !== S.me.avatar ? ONB.editAv : null, p_mode: null });
      closeSheet(); await loadState(); await loadBoard().catch(() => {}); render();
    } catch (e) { b.disabled = false; showErr('profErr', e); }
  });
}

// ── admin placeholder (the controller dashboard comes next) ──
function renderAdmin() {
  app.innerHTML = `<div class="auth"><div class="auth-box center">${brand()}<div class="card"><h2>${esc(t('adminTitle'))}</h2>
    <p class="muted small">${esc(t('adminNote'))}</p><button class="btn secondary" data-act="logout">${esc(t('logout'))}</button></div></div></div>`;
}

// ── sheets, toasts, celebrations ──
function sheet(html) { closeSheet(); const d = document.createElement('div'); d.className = 'sheet-bg'; d.id = 'sheet'; d.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(d); d.querySelector('button,input')?.focus(); }
function closeSheet() { document.getElementById('sheet')?.remove(); }
function toast(msg) {
  const host = document.getElementById('toasts'), el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; host.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
const CELEB = []; let celebShowing = false;
function celebrate(c) { CELEB.push(c); if (!celebShowing) nextCeleb(); }
function nextCeleb() {
  const c = CELEB.shift(); if (!c) { celebShowing = false; return; }
  celebShowing = true;
  const host = document.getElementById('toasts'), el = document.createElement('div');
  el.className = 'celebrate'; el.setAttribute('role', 'status');
  el.innerHTML = `${c.img ? `<img class="px" src="${esc(c.img)}" alt="">` : ''}<div class="grow"><div class="big">${esc(c.big)}</div><div class="msg">${esc(c.msg)}</div></div>`;
  host.appendChild(el);
  let gone = false; const close = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => { el.remove(); nextCeleb(); }, reduced() ? 0 : 350); };
  el.addEventListener('click', close); setTimeout(close, 2800);
}
function streakMessage(streak) {
  const ms = CFG.messages || [];
  const m = ms.find(x => x[0] === streak) || ms.find(x => x[0] == null);
  const txt = m ? m[1] : 'ما شاء الله! {streak} أيام من الاستمرار';
  return txt.replace(/\{(\w+)\}/g, (all, k) => ({ streak: num(streak), player_name: S.me.name, points: num(S.points), longest: num(S.streak.longest) }[k] ?? all));
}
function bump(key) { if (reduced()) return; const el = app.querySelector(`[data-bump="${key}"]`); if (el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } }

// ── completing tasks (optimistic, with a safe offline queue; "saved" only after the server says so) ──
function toggleTask(id) {
  const x = TASKS.find(k => k.id === id); if (!x) return;
  const st = taskState(x); if (!['active', 'pending', 'completed'].includes(st)) return;
  x.done = !x.done; x.unsaved = true; QUEUE[id] = x.done; saveQueue();
  render();
  if (!BUSY.has(id)) flushOne(id);
}
async function flushOne(id) {
  if (!(id in QUEUE)) return;
  if (!navigator.onLine) { setNet('off'); return; }
  const want = QUEUE[id]; BUSY.add(id);
  const { data, error } = await sb.rpc('complete_task', { p_instance: id, p_done: want });
  BUSY.delete(id);
  const x = TASKS.find(k => k.id === id);
  if (error) {
    if (isNet(error)) { setNet('off'); render(); return; }
    delete QUEUE[id]; saveQueue(); toast(errMsg(error));
    try { await loadState(); } catch (e) {} render(); return;
  }
  if (netState === 'off') setNet('on');
  if (QUEUE[id] !== want) return flushOne(id);           // tapped again while saving
  delete QUEUE[id]; saveQueue();
  if (x) { x.done = data.done; x.unsaved = false; }
  const before = S.points;
  S.points = data.points; S.streak.cur = data.streak; S.streak.longest = data.longest;
  const meRow = BOARD?.rows?.find(r => r[0] === S.me.id); if (meRow) meRow[3] = data.points;
  let needState = false;
  for (const gid of data.granted || []) {
    const a = (S.achievements || []).find(k => k.id === gid);
    if (a) { a.unlockedAt = new Date(now()).toISOString(); celebrate({ img: a.image, big: a.title || t('newAch'), msg: a.message || a.name }); }
    else needState = true;
  }
  for (const rid of data.revoked || []) { const a = (S.achievements || []).find(k => k.id === rid); if (a) a.unlockedAt = null; }   // silent
  if (data.changed && data.streak > data.streakBefore) celebrate({ img: 'img/orange.webp', big: num(data.streak), msg: streakMessage(data.streak) });
  render();
  if (data.points !== before) bump('pts');
  if (data.streak !== data.streakBefore) bump('streak');
  if (needState) loadState().then(render, () => {});
}
async function flushQueue() { for (const id of Object.keys(QUEUE).map(Number)) if (!BUSY.has(id)) await flushOne(id); }
function setNet(s) { if (netState === s) return; netState = s; const top = app.querySelector('.top'); if (top && S && !needsOnboarding()) top.outerHTML = topBar(); }
addEventListener('online', () => { setNet('on'); flushQueue(); poll(true); });
addEventListener('offline', () => setNet('off'));

// ── light polling (no Realtime: keeps far under the free limits) ──
// board_version every 45 s (tiny); race_board only if something changed; my_state every 5 min or at day change.
// Nothing runs while the tab is hidden or after 5 minutes without interaction.
const IDLE_MS = 5 * 60e3;
async function poll(force) {
  if (!S || S.me.role === 'admin' || document.hidden) return;
  if (!force && Date.now() - lastInteract > IDLE_MS) return;
  try {
    const pairWait = (S.pair?.status === 'pending' && S.pair.mine) || S.outgoing;
    const bv = await rpc('board_version');
    SKEW = bv.now - Date.now();
    let changed = false;
    if (bv.today !== S.today || Date.now() - lastStateAt > 5 * 60e3 || pairWait) { await loadState(); changed = true; }
    if (Date.now() - lastCfgAt > 15 * 60e3) { await loadConfig(); changed = true; }
    if (bv.v !== lastV && !needsOnboarding()) { await loadBoard(); changed = true; }
    if (qCount()) flushQueue();
    if (changed && !document.getElementById('sheet') && !isTyping()) rerender();
  } catch (e) { /* shown via the status dot */ }
}
const isTyping = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
let pollTimer = null;
function schedule() {
  clearTimeout(pollTimer);
  const pairWait = S && ((S.pair?.status === 'pending' && S.pair.mine) || S.outgoing);
  pollTimer = setTimeout(async () => { await poll(); schedule(); }, pairWait ? 8000 : 45000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastInteract = Date.now(); poll(true); } });
for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart']) addEventListener(ev, () => { const idle = Date.now() - lastInteract > IDLE_MS; lastInteract = Date.now(); if (idle) poll(true); }, { passive: true });

// 1-second tick: countdowns only, plus day change and the start of the race
setInterval(() => {
  if (!S || document.hidden) return;
  for (const el of app.querySelectorAll('[data-cd]')) el.textContent = fmtLeft(+el.dataset.cd - now());
  for (const el of app.querySelectorAll('[data-cd-big]')) el.innerHTML = bigCountdown(+el.dataset.cdBig - now());
  const g = gameDate(now());
  if (S.today && g > S.today && !tickBusy && Date.now() - lastStateAt > 30e3) { tickBusy = true; loadState().then(() => { SEL = clampSel(today()); rerender(); }, () => {}).finally(() => tickBusy = false); }
  if (app.querySelector('.task') && [...app.querySelectorAll('[data-cd]')].some(el => +el.dataset.cd <= now()) && !isTyping()) render();   // something just closed
}, 1000);
let tickBusy = false;

// ── one click handler for everything ──
document.addEventListener('click', onClick);   // one listener for the page and sheets
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
async function onClick(e) {
  if (e.target.id === 'sheet') return closeSheet();
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const v = b.dataset.v, act = b.dataset.act;
  const run = async (fn, errBox = 'pairErr') => { b.disabled = true; try { await fn(); } catch (er) { showErr(errBox, er); } finally { b.disabled = false; } };
  switch (act) {
    case 'reload': return location.reload();
    case 'authtab': AUTH_TAB = v; return renderAuth();
    case 'tab': TAB = v; render(); return scrollTo(0, 0);
    case 'toggle': return toggleTask(+v);
    case 'sel': SEL = v; return render();
    case 'wk': { const g = CFG.game, wk = Math.floor(dayDiff(SEL, g.start) / 7) + +v; let d = addDays(g.start, wk * 7 + 6); if (d > today()) d = today(); SEL = clampSel(d); return render(); }
    case 'rtab': RACE_TAB = v; return render();
    case 'findMe': return findMe();
    case 'ach': return achSheet(v);
    case 'closeSheet': return closeSheet();
    case 'theme': case 'setTheme': {
      const th = act === 'setTheme' ? v : (document.documentElement.dataset.theme === 'day' ? 'night' : 'day');
      document.documentElement.dataset.theme = th; localStorage.setItem('dima-theme', th); return S ? render() : renderAuth();
    }
    case 'logout': await sb.auth.signOut(); S = null; BOARD = null; ONB = {}; TAB = 'home'; return renderAuth();
    case 'editProfile': return editProfile();
    case 'pickAv':
      if (b.closest('#profAv')) { ONB.editAv = v; b.parentElement.querySelectorAll('.avatar-btn').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
      ONB.avatar = v; return renderOnboarding();
    case 'avatarNext': ONB.avatarPicked = true; return renderOnboarding();
    case 'nameBack': ONB.avatarPicked = false; return renderOnboarding();
    case 'mode': return run(async () => {
      await rpc('set_profile', { p_display_name: null, p_avatar: null, p_mode: v }); ONB.forceMode = false; ONB.skipPair = false;
      await loadState(); renderOnboarding();
    }, 'onbErr');
    case 'onbBack': ONB.forceMode = true; return renderOnboarding();
    case 'skipPair': ONB.skipPair = true; return renderOnboarding();
    case 'switchMode': return run(async () => { await rpc('set_profile', { p_display_name: null, p_avatar: null, p_mode: v }); await loadState(); render(); });
    case 'createPair': return run(async () => { await rpc('create_pair'); await loadState(); rerender(); schedule(); });
    case 'regen': return run(async () => { await rpc('regenerate_invite'); await loadState(); rerender(); });
    case 'cancelPair': return run(async () => { await rpc('cancel_pair'); await loadState(); rerender(); });
    case 'answer': return run(async () => { await rpc('answer_join', { p_accept: v === '1' }); await loadState(); await loadBoard().catch(() => {}); rerender(); });
    case 'requestJoin': return run(async () => { await rpc('request_join', { p_code: PAIRUI.code }); PAIRUI = {}; await loadState(); rerender(); schedule(); });
    case 'withdraw': return run(async () => { await rpc('withdraw_request'); await loadState(); rerender(); });
    case 'copyCode':
      try { await navigator.clipboard.writeText(v); toast(t('copied')); }
      catch (er) { const r = document.createRange(); const box = app.querySelector('.code-box'); if (box) { r.selectNodeContents(box); getSelection().removeAllRanges(); getSelection().addRange(r); } }
      return;
  }
}

sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && S) { S = null; renderAuth(); } });
boot().then(schedule);
})();
