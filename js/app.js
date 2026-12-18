/* ════════════════════════════════════════════════════════════════════
   ديمة — player app (plain JS, no build step).
   One account, two separate sections:
     ديمة   — private personal habits, streak, achievements, statistics, daily quote
     مشكاه  — the shared competition: points, ثنائيات, race track, leaderboard
   Every rule is enforced by the database; this file shows state and sends actions.
   ════════════════════════════════════════════════════════════════════ */
(() => {
'use strict';

// ── texts (the controller can override any key from the visual editor; published via site_config.content) ──
const TXT = {
  announce: '',   // competition announcement shown at the top of مشكاة (empty = hidden)
  small: 'جدول', big: 'ديمة', appName: 'ديمة', tagline: 'فاستبقوا الخيرات',
  login: 'دخول', signup: 'حساب جديد', username: 'اسم المستخدم', password: 'كلمة المرور', password2: 'أعيدي كتابة كلمة المرور',
  invite: 'رمز الدعوة', loginBtn: 'ادخلي', signupBtn: 'أنشئي حسابك', regClosed: 'التسجيل مغلق حاليًا.',
  pwHint: '6 أحرف على الأقل. احفظيها جيدًا؛ لا يوجد بريد لاسترجاعها، والإشراف يستطيع إعادة تعيينها.',
  pwMismatch: 'كلمتا المرور غير متطابقتين',
  avatarTitle: 'اختاري شخصيتك', avatarHint: 'تظهر شخصيتك في ملفك وفي مشكاة، ويمكنك تغييرها لاحقًا.', start: 'ابدئي',
  secDima: 'ديمة', secMishkah: 'مشكاة', secDimaD: 'جدول المتابعة', secMishkahD: 'مسار الحفظ',
  hello: 'أهلًا {name}', helloSub: 'خطوة صغيرة كل يوم تصنع أثرًا كبيرًا.', day: 'اليوم {d} من {n}',
  quoteLabel: 'رسالة اليوم', streak: 'سلسلة الاستمرار', streakNone: 'ابدئي سلسلتك اليوم', streakCheer: 'فتح الله عليك!',
  pendingTitle: 'مهام الأمس', pendingCloses: 'تُغلق بعد', todayHabits: 'ميثاق اللقاء', weeklyTitle: 'تحدي الأسبوع', bonus: 'مَعين الآي', optional: 'اختياري',
  dayTasks: 'جدول المتابعة', todayCard: 'إنجاز اليوم', doneOf: '{n} من {m} مكتملة', leftN: 'متبقية: {n}', allDoneToday: 'أتممتِ مهام اليوم',
  cardToProgress: 'سلسلة الاستمرار. اضغطي لعرض إنجاز اليوم', cardToStreak: 'إنجاز اليوم. اضغطي للعودة إلى سلسلة الاستمرار', streakStart: 'ابدئي سلسلتك اليوم',
  historyTitle: 'سجلّ الإنجاز', todayWord: 'اليوم', historyNone: 'لا يوجد سجل بعد.', dayProgress: '{n} من {m}', closesIn: 'يُغلق بعد', closed: 'مغلقة', completed: 'منجزة', notDone: 'لم تُنجز',
  unsaved: 'غير محفوظ', saving: 'جارٍ الحفظ…', noTasks: 'لا توجد مهام لهذا اليوم.', readOnly: 'سجلّ للعرض فقط',
  weekTitle: 'أسبوعك', prevWeek: 'الأسبوع السابق', nextWeek: 'الأسبوع التالي',
  st_done: 'مكتمل', st_partial: 'جزئي', st_pending: 'بانتظارك', st_missed: 'فات', st_upcoming: 'قادم', st_none: '—',
  statsTitle: 'إحصاءاتي', statsMore: 'كل الإحصاءات', statsPrivate: 'هذه الإحصاءات خاصة بكِ وحدك.',
  curStreak: 'السلسلة الحالية', longest: 'أطول سلسلة', tasksDone: 'مهام منجزة', completion: 'نسبة الإنجاز', successDays: 'أيام مكتملة',
  weekProgress: 'إنجاز هذا الأسبوع', habitsTitle: 'ثباتك في كل عادة', achCount: 'إنجازات جمعتِها',
  lateLabel: 'بعد الموعد — تُحسب بـ {n} نقاط', lateGroup: 'مهام سابقة متاحة', lateGroupD: 'تُحسب بنقاط أقل حتى الموعد النهائي', donePast: 'منجزة سابقًا',
  onTimeTill: 'كاملة النقاط حتى', earned: 'حصلتِ على {n}', thisWeek: 'مهام الأسبوع',
  uncheckTitle: 'إلغاء تحديد المهمة؟', uncheckLate: 'ستُحذف {a} نقاط، وإعادة التحديد بعد الموعد تمنحك {l} نقاط فقط.', uncheckYes: 'إلغاء التحديد', keep: 'إبقاؤها', provisional: '{n} ما زالت مفتوحة',
  finalNote: 'النِّسب تشمل المهام التي صدرت فقط؛ المهام المفتوحة قد تتغير حتى تُغلق.',
  achTitle: 'خزانة الإنجازات', achLocked: 'مقفل', achSoon: 'تُضاف الإنجازات قريبًا.', unlockedOn: 'حصلتِ عليه في {date}', newAch: 'إنجاز جديد!',
  mJoinTitle: 'أهلًا بكِ في مشكاة', mJoinD: 'مشكاة مسار الحفظ وسباقٌ مشترك: مهامٌّ بنقاط، ومضمار، وترتيب. اختاري طريقة مشاركتك.',
  modeInd: 'فردي', modeIndD: 'تتقدمين في السباق وحدك.', modePair: 'ثنائي', modePairD: 'تتسابقين مع ثنائيتك في مسار واحد، ولكلٍّ منكما نقاطها.',
  pairsLockedNote: 'اعتُمدت النتائج فأُغلق تكوين الثنائيات.', pairLocked: 'اعتُمدت النتائج فأُغلق تكوين الثنائيات.',
  wantPair: 'تريدين المشاركة مع ثنائية؟ يمكنكِ تكوين ثنائي في أي وقت، وتبقى نقاطكِ كما هي.', toPair: 'كوّني ثنائيًا', toInd: 'المتابعة فرديًا',
  pairTitle: 'ثنائيتك', createPair: 'أنشئي ثنائيًا', createPairD: 'تحصلين على رمز ترسلينه إلى ثنائيتك.',
  joinPair: 'انضمي بالرمز', joinPairD: 'أدخلي الرمز الذي أرسلته ثنائيتك، فتصبحان ثنائيًا مباشرة.', check: 'تحقّقي',
  shareCode: 'أرسلي هذا الرمز إلى ثنائيتك — عندما تُدخله تصبحان ثنائيًا مباشرة، ويُستخدم الرمز مرة واحدة فقط', copy: 'نسخ', copied: 'نُسخ الرمز', newCode: 'رمز جديد', cancelPair: 'إلغاء الثنائي',
  waitingPartner: 'بانتظار أن تُدخل ثنائيتك الرمز…', requestFrom: '{name} تطلب أن تكون ثنائيتك', accept: 'قبول', decline: 'رفض',
  sendRequest: 'انضمّي الآن', joined: 'أصبحتما ثنائيًا!', waitingAccept: 'أُرسل طلبك. بانتظار موافقة {name}…', withdraw: 'سحب الطلب',
  codeOf: 'ثنائي مع {name}', codeBusyNote: 'هناك طلب آخر على هذا الرمز الآن.', partnerToday: 'أنجزت اليوم {n}',
  points: 'نقطة', myPoints: 'نقاطي', rank: 'ترتيبي', compTasks: 'مهامّ مشكاة', compArchive: 'مهامّ مغلقة', noComp: 'لا توجد مهامّ مفتوحة الآن. ترقّبي الجديد!',
  track: 'المضمار', board: 'الترتيب', tabAll: 'الكل', tabInd: 'الفرديات', tabPairs: 'الثنائيات', search: 'ابحثي عن اسم', findMe: 'أين أنا؟',
  start_: 'البداية', finish: 'خط النهاية', avgPts: 'متوسط', noOne: 'لا يوجد أحد بعد.',
  preTitle: 'يبدأ السباق بعد', preNote: 'جهّزي شخصيتك وثنائيتك؛ تظهر المهام عند البداية.',
  graceNote: 'انتهت أيام السباق. يمكنك إكمال المهام المفتوحة حتى {date}.', endNote: 'انتهى سباق مشكاة! شكرًا لمشاركتك، وتقبّل الله منا ومنكِ.',
  pausedNote: 'الموقع متوقف مؤقتًا. ستُمدَّد المواعيد عند الاستئناف.', maintNote: 'الموقع في صيانة قصيرة. يمكنك التصفح، والحفظ متوقف مؤقتًا.',
  profile: 'حسابي', back: 'رجوع', save: 'حفظ', done: 'تم', editProfile: 'تعديل الاسم والشخصية', nameLabel: 'الاسم الظاهر',
  theme: 'المظهر', night: 'ليلي', dayMode: 'نهاري', logout: 'تسجيل الخروج', modeLabel: 'المشاركة في مشكاة', notJoined: 'لم تنضمي بعد',
  offline: 'لا يوجد اتصال — ستُحفظ تغييراتك عند عودة الإنترنت', unsavedN: '{n} تغييرات بانتظار الحفظ',
  adminTitle: 'حساب الإشراف', adminNote: 'هذا حساب إشراف. افتحي لوحة التحكم من الرابط الخاص بها.',
  loadFail: 'تعذّر الاتصال بالخادم.', retry: 'إعادة المحاولة', loading: 'جارٍ التحميل…'
};
const ERR = {
  invalid_credentials: 'اسم المستخدم أو كلمة المرور غير صحيحة', weak_password: 'كلمة المرور من 6 إلى 72 حرفًا',
  username_taken: 'هذا الاسم مستخدم، اختاري اسمًا آخر', invalid_username: 'الاسم من 2 إلى 24 حرفًا، بلا رموز خاصة',
  registration_closed: 'التسجيل مغلق حاليًا', invite_invalid: 'رمز الدعوة غير صالح', try_later: 'ضغط كبير الآن، حاولي بعد دقيقة',
  pairs_locked: 'اعتُمدت النتائج فأُغلق تكوين الثنائيات', already_in_pair: 'أنتِ في ثنائي بالفعل', request_pending: 'لديك طلب انضمام قيد الانتظار',
  code_invalid: 'الرمز غير صحيح', code_used: 'هذا الرمز لم يعد صالحًا', code_cancelled: 'أُلغي هذا الرمز', code_busy: 'هناك طلب آخر على هذا الرمز، حاولي لاحقًا',
  own_code: 'هذا رمزك أنتِ', no_pending_pair: 'لا يوجد ثنائي قيد الانتظار', no_request: 'لا يوجد طلب', pair_full: 'الثنائي مكتمل',
  partner_already_paired: 'انضمّت هذه اللاعبة إلى ثنائي آخر', leave_pair_first: 'ألغي الثنائي أولًا', no_avatar: 'اختاري شخصية أولًا',
  not_joined: 'انضمي إلى مشكاة أولًا', maintenance: 'الموقع في صيانة قصيرة، حاولي بعد قليل', game_paused: 'الموقع متوقف مؤقتًا', game_finalized: 'انتهى سباق مشكاة',
  task_not_found: 'المهمة غير موجودة', task_not_open: 'لم تُفتح هذه المهمة بعد', task_closed: 'أُغلقت هذه المهمة',
  account_disabled: 'هذا الحساب موقوف، تواصلي مع الإشراف', no_profile: 'الحساب غير موجود', network: 'تعذّر الاتصال. تحقّقي من الإنترنت'
};

// ── setup ──
const CONF = window.RACE_CONFIG || {};
const app = document.getElementById('app');
const PARAMS = new URLSearchParams(location.search);
const EDIT = PARAMS.has('edit') && window.parent !== window;   // visual editor preview inside the controller
if (!CONF.url || !window.supabase) { app.innerHTML = '<div class="loading">' + TXT.loadFail + '</div>'; return; }
// the live site and /preview/ share one browser storage (same domain): keep their logins apart, and drop the old shared key
const AUTH_KEY = CONF.env === 'test' ? 'dima-test-auth' : 'dima-live-auth';
try { localStorage.removeItem('dima-auth'); } catch {}
const BAD_TOKEN = e => /suitable key|wrong key type|bad_jwt|invalid jwt|jwt expired|JWSError|invalid claim/i.test((e && (e.message || e.code)) || '');
const sb = window.supabase.createClient(CONF.url, CONF.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY } });

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NF = new Intl.NumberFormat('en-US');   // all numbers in English digits
const num = n => NF.format(n);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let CFG = null, S = null, BOARD = null, SKEW = 0, DT = [], MT = [];
let SEC = 'dima', PROFILE = false, AUTH_TAB = 'login', PAIRUI = {}, ONB = {}, EDIT_CONTENT = null;
const UI = { dima: { sel: null, view: 'home', scroll: 0, week: null }, mishkah: { tab: 'all', search: '', scroll: 0, showArchive: false } };
const WEEKS = {};
let lastV = null, lastStateAt = 0, lastCfgAt = 0, lastInteract = Date.now(), netState = 'on';
let QUEUE = {}; const BUSY = new Set();
const content = () => EDIT_CONTENT || CFG?.site?.content || {};
const t = (k, v) => { let s = content()[k] ?? TXT[k] ?? k; if (v) s = s.replace(/\{(\w+)\}/g, (m, x) => v[x] ?? m); return s; };
// visible text: editable in the controller's visual editor
const T = (k, v) => EDIT ? `<span data-t="${k}">${esc(t(k, v)) || '…'}</span>` : esc(t(k, v));
// decorative images: the controller may replace them (only files from this project's storage are accepted)
let IMGS = {};
const IMG_OK = u => typeof u === 'string' && /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/site-assets\/[A-Za-z0-9/_.-]+$/.test(u);
const IM = (k, def) => IMG_OK(IMGS[k]) ? IMGS[k] : def;
const imgAttr = k => EDIT ? ` data-img="${k}"` : '';

const ICON = {
  check: '<path d="M5 12.5 10 17 19 7"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  right: '<path d="m9 6 6 6-6 6"/>', left: '<path d="m15 6-6 6 6 6"/>', chev: '<path d="m6 9 6 6 6-6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  leaf: '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15"/><path d="M5 19c3-4 6-6 9-8"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8S10 3 7.5 4.5 9 8 12 8zm0 0s2-5 4.5-3.5S15 8 12 8z"/>'
};
const svg = (k, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICON[k]}</svg>`;

// ── time (server time; device clocks can't cheat) ──
const now = () => Date.now() + SKEW;
let DF = null;
const tz = () => CFG?.game?.tz || 'Asia/Riyadh';
const gameDate = ms => (DF ||= new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit' })).format(new Date(ms));
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);
const arF = o => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { ...o, timeZone: 'UTC' });
const fmtDate = d => { const x = new Date(d + 'T12:00:00Z'); return `${x.getUTCDate()} ${arF({ month: 'long' }).format(x)}`; };
const fmtWd = d => arF({ weekday: 'short' }).format(new Date(d + 'T12:00:00Z'));
const fmtWhen = ms => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: tz() }).format(new Date(ms));
function fmtLeft(ms) {
  ms = Math.max(0, ms); const s = Math.floor(ms / 1000), d = Math.floor(s / 86400);
  if (d >= 2) return daysAr(d);
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return [h, m, ss].map(x => String(x).padStart(2, '0')).join(':');
}
const today = () => S?.today || gameDate(now());
// proper Arabic counting: يوم واحد / يومين / 3 أيام … 10 أيام / 11 يومًا
function daysAr(n) {
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومين';
  if (n >= 3 && n <= 10) return num(n) + ' أيام';
  return num(n) + ' يومًا';
}
function streakPhrase(n) {
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومين متتاليين';
  if (n >= 3 && n <= 10) return num(n) + ' أيام متتالية';
  return num(n) + ' يومًا متتاليًا';
}
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const dayStartMs = d => {   // midnight of game date d in the game timezone
  let guess = Date.parse(d + 'T00:00:00Z');
  for (let i = 0; i < 3; i++) { const off = Date.parse(new Date(guess).toLocaleString('en-US', { timeZone: tz() }) + ' UTC') - guess; guess = Date.parse(d + 'T00:00:00Z') - off; }
  return guess;
};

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
function report(kind, detail) { if (errCount++ < 5 && S && !EDIT) sb.rpc('log_client_error', { p_kind: kind, p_detail: String(detail).slice(0, 300) }).then(() => {}, () => {}); }
addEventListener('error', e => report('js', (e.message || '') + ' @' + (e.lineno || '')));
addEventListener('unhandledrejection', e => report('promise', e.reason?.message || e.reason));

async function loadConfig() {
  CFG = await rpc('public_config'); lastCfgAt = Date.now(); DF = null;
  SKEW = CFG.now - Date.now();
  applyAppearance(CFG.site?.appearance);
}
const dRow = r => ({ id: r[0], kind: r[1], date: r[2], opens: r[3], closes: r[4], title: r[5], desc: r[6], icon: r[7], sort: r[8], done: r[9], category: r[10], optional: r[11], streak: r[12] });
const mRow = r => ({ id: r[0], kind: r[1], date: r[2], opens: r[3], closes: r[4], title: r[5], desc: r[6], icon: r[7], sort: r[8], done: r[9], points: r[10], late: r[11] ?? 5, awarded: r[12] ?? null });
async function loadState() {
  S = await rpc('my_state'); lastStateAt = Date.now(); SKEW = S.now - Date.now();
  if (S.me.role === 'admin') return;
  QUEUE = JSON.parse(localStorage.getItem('dima-q2-' + S.me.id) || '{}');
  DT = (S.dima.tasks || []).map(dRow).filter(x => x.kind !== 'weekly'); MT = (S.mishkah.tasks || []).map(mRow);   // ديمة has no weekly challenge any more
  for (const [list, p] of [[DT, 'd'], [MT, 'm']]) for (const tk of list) {
    const k = p + tk.id; if (!(k in QUEUE)) continue;
    if (QUEUE[k] === tk.done) delete QUEUE[k]; else { tk.done = QUEUE[k]; tk.unsaved = true; }
  }
  saveQueue();
  if (S.dima.week) WEEKS[S.dima.week.start] = S.dima.week;
  if (!UI.dima.sel || UI.dima.sel > today()) UI.dima.sel = today();
  if (!UI.dima.week || !WEEKS[UI.dima.week]) UI.dima.week = S.dima.week?.start;
}
async function loadBoard() { if (!S?.me?.joined) return; BOARD = await rpc('race_board'); lastV = BOARD.v; }
const saveQueue = () => { if (S?.me && !EDIT) localStorage.setItem('dima-q2-' + S.me.id, JSON.stringify(QUEUE)); };
const qCount = () => Object.keys(QUEUE).length;

// appearance tokens published by the controller (only safe CSS values reach here; the database checks them too)
function applyAppearance(a) {
  let st = document.getElementById('appearance'); if (!st) { st = document.createElement('style'); st.id = 'appearance'; document.head.appendChild(st); }
  if (!a || typeof a !== 'object') { st.textContent = ''; IMGS = {}; return; }
  const ok = (k, v) => /^--[a-z0-9-]{1,40}$/.test(k) && /^[#(),.%0-9a-zA-Z \-]{1,300}$/.test(v) && !/(url|expression|image|var)\s*\(/i.test(v);
  const block = (sel, o) => o && typeof o === 'object' ? `${sel}{${Object.entries(o).filter(([k, v]) => ok(k, String(v))).map(([k, v]) => `${k}:${v}`).join(';')}}` : '';
  IMGS = a.images && typeof a.images === 'object' ? a.images : {};
  let css = block(':root', a.all) + block(':root[data-theme="day"]', a.day) + block(':root[data-theme="night"]', a.night);
  if (a.fontUrl && /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/site-assets\/[A-Za-z0-9/_.-]+$/.test(a.fontUrl)) {
    css += `@font-face{font-family:"DimaCustom";src:url("${a.fontUrl}");font-display:swap}:root{--font-ui:"DimaCustom","Readex Pro",system-ui,sans-serif}`;
  }
  st.textContent = css;
}

// ── boot ──
async function boot(retried) {
  try {
    await loadConfig();
    const { data: { session } } = await sb.auth.getSession();
    if (EDIT) return startEditPreview(session);
    if (!session) return renderAuth();
    await enter();
  } catch (e) {
    // a stale login (e.g. from another copy of the site) must never lock the page: forget it and start again
    if (BAD_TOKEN(e) && !retried) { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); try { localStorage.removeItem(AUTH_KEY); } catch {} return boot(true); }
    renderFail(e);
  }
}
async function enter() {
  try { await loadState(); }
  catch (e) {
    if (/no_profile|account_disabled|JWT|jwt/.test(e.message || '') || BAD_TOKEN(e)) { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); renderAuth(/account_disabled/.test(e.message) ? errMsg(e) : ''); return; }
    throw e;
  }
  if (S.me.role === 'admin') return renderAdmin();
  SEC = localStorage.getItem('dima-sec-' + S.me.id) === 'mishkah' ? 'mishkah' : 'dima';   // remembers the last section; ديمة first
  if (!S.me.onboarded) return renderOnboarding();
  try { await loadBoard(); } catch (e) { /* the board shows when it arrives */ }
  render(); flushQueue();
}
function renderFail(e) {
  app.innerHTML = `<div class="loading"><div class="center"><p>${esc(t('loadFail'))}<br><span class="small muted">${esc(errMsg(e))}</span></p>
    <button class="btn" data-act="reload">${esc(t('retry'))}</button></div></div>`;
}

// ── auth ──
function brand() {
  return `<h1 class="brand-title"><span class="small-word">${T('small')}</span>
    <img class="big-word night" src="img/dima-title-night.webp" alt="${esc(t('big'))}" width="706" height="325">
    <img class="big-word day" src="img/dima-title-day.webp" alt="" width="706" height="325"><span class="tagline">${T('tagline')}</span></h1>`;
}
function renderAuth(msg = '') {
  const reg = CFG?.game?.registration || 'open';
  const isUp = AUTH_TAB === 'signup';
  app.innerHTML = `<div class="auth"><div class="auth-box glass-panel">${brand()}
    <div class="seg" role="group" data-n="2" data-i="${isUp ? 1 : 0}"><span class="seg-ind"></span><button data-act="authtab" data-v="login" aria-pressed="${!isUp}">${T('login')}</button>
      <button data-act="authtab" data-v="signup" aria-pressed="${isUp}">${T('signup')}</button></div>
    ${isUp && reg === 'closed' ? `<div class="note err">${T('regClosed')}</div>` : `
    <form id="authForm" novalidate>
      <div class="field"><label class="label" for="fName">${T('username')}</label>
        <input class="input" id="fName" autocomplete="username" maxlength="24" required></div>
      <div class="field"><label class="label" for="fPw">${T('password')}</label>
        <input class="input" id="fPw" type="password" autocomplete="${isUp ? 'new-password' : 'current-password'}" maxlength="72" required></div>
      ${isUp ? `<div class="field"><label class="label" for="fPw2">${T('password2')}</label>
        <input class="input" id="fPw2" type="password" autocomplete="new-password" maxlength="72" required>
        <div class="tiny faint" style="margin-top:6px">${T('pwHint')}</div></div>
        ${reg === 'invite' ? `<div class="field"><label class="label" for="fCode">${T('invite')}</label>
        <input class="input" id="fCode" autocomplete="off" maxlength="12" dir="ltr" style="text-transform:uppercase"></div>` : ''}` : ''}
      <button class="btn block" type="submit">${esc(isUp ? t('signupBtn') : t('loginBtn'))}</button>
      <div id="authMsg" role="alert">${msg ? `<div class="note err">${esc(msg)}</div>` : ''}</div>
    </form>`}
  </div>${footer()}</div>`;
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
    app.innerHTML = `<div class="loading">${esc(t('loading'))}</div>`;
    await enter();
  } catch (e) { fail(errMsg(e)); }
}

// ── general onboarding: choose an avatar once (not tied to مشكاه) ──
function renderOnboarding() {
  const sel = ONB.avatar || S.me.avatar;
  app.innerHTML = `<div class="auth"><div class="auth-box glass-panel" style="max-width:480px">
    <h1 class="center">${T('avatarTitle')}</h1><p class="center small muted" style="margin:6px 0 16px">${T('avatarHint')}</p>
    ${avatarGrid(sel)}
    <button class="btn block" style="margin-top:18px" data-act="onbDone" ${sel ? '' : 'disabled'}>${T('start')}</button><div id="onbErr"></div></div></div>`;
}
function showErr(id, e) { const el = document.getElementById(id); if (el) el.innerHTML = `<div class="note err">${esc(typeof e === 'string' ? e : errMsg(e))}</div>`; else toast(errMsg(e)); }
const avKey = id => 'av-' + String(id).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 27);
const AVS = () => (CFG?.avatars || []).map(a => ({ id: a[0], url: IM(avKey(a[0]), a[1]), enabled: a[2] }));
const avUrl = id => AVS().find(a => a.id === id)?.url || 'avatars/runner-grey.webp';
function avatarGrid(sel) {
  return `<div class="avatars" role="radiogroup">${AVS().filter(a => a.enabled || a.id === sel).map(a =>
    `<button class="avatar-btn" data-act="pickAv" data-v="${esc(a.id)}" aria-pressed="${a.id === sel}" aria-label="شخصية"><img class="av" src="${esc(a.url)}" alt=""></button>`).join('')}</div>`;
}

// ════════════════════════════════════════════════════════════════════
// shell: header · section view · floating ديمة | مشكاه switch
// ════════════════════════════════════════════════════════════════════
function render() {
  if (!S) return;
  if (S.me.role === 'admin' && !EDIT) return renderAdmin();
  if (!S.me.onboarded && !EDIT) return renderOnboarding();
  if (!document.getElementById('view')) {
    app.innerHTML = `<div class="app" id="shell"><div id="hdr"></div><div id="banners"></div><div id="view" class="view"></div>${footer()}</div>
      <nav class="secnav" id="secnav" aria-label="الأقسام" data-i="0"><span class="secnav-ind"></span>
        <button data-act="sec" data-v="dima"><b>${T('secDima')}</b><small>${T('secDimaD')}</small></button>
        <button data-act="sec" data-v="mishkah"><b>${T('secMishkah')}</b><small>${T('secMishkahD')}</small></button></nav>`;
  }
  document.getElementById('shell').dataset.sec = SEC;
  document.body.dataset.sec = SEC;
  const nav = document.getElementById('secnav');
  nav.dataset.i = SEC === 'dima' ? 0 : 1;
  nav.classList.toggle('dim', PROFILE);
  for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-current', !PROFILE && b.dataset.v === SEC ? 'page' : 'false');
  document.getElementById('hdr').innerHTML = topBar();
  document.getElementById('banners').innerHTML = banners();
  const keep = scrollY;
  document.getElementById('view').innerHTML = PROFILE ? viewProfile() : SEC === 'dima' ? viewDima() : viewMishkah();
  bindForms();
  scrollTo(0, keep);
}
// switching section: each keeps its own scroll position and state
function switchSection(to) {
  if (to === SEC && !PROFILE) { scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); return; }
  if (!PROFILE) UI[SEC].scroll = scrollY;
  const dir = to === 'mishkah' ? 'fwd' : 'back';
  SEC = to; PROFILE = false;
  if (S?.me && !EDIT) localStorage.setItem('dima-sec-' + S.me.id, to);
  render();
  scrollTo(0, UI[to].scroll || 0);
  const v = document.getElementById('view');
  if (!reduced()) { v.classList.remove('enter-fwd', 'enter-back'); void v.offsetWidth; v.classList.add('enter-' + dir); }
  if (to === 'mishkah' && S.me.joined && !BOARD) loadBoard().then(render, () => {});
}
const footer = () => `<footer class="logos"><img src="img/logo-crescent.webp" alt="أُهبة"><img src="img/logo-ishraq.webp" alt="إشراق 4"></footer>`;
function topBar() {
  const n = qCount(), th = document.documentElement.dataset.theme === 'night';
  return `<header class="top">
    <div class="brand-mini" role="heading" aria-level="1">${T('small')} ${T('big')}</div>
    <div class="top-ctl">
      <button class="hdr-btn me-pill" data-act="profile" aria-label="${esc(t('profile'))}">
        <span class="circle"><img src="${esc(avUrl(S.me.avatar))}" alt="">${netState === 'off' || n ? `<i class="net-dot ${netState === 'off' ? 'off' : 'sync'}"></i>` : ''}</span>
        <span class="pp">${esc(S.me.name)}</span></button>
      <button class="hdr-btn theme-btn" data-act="theme" aria-label="${esc(t('theme'))}">${svg(th ? 'sun' : 'moon')}</button>
    </div></header>`;
}
function banners() {
  const out = [], n = qCount();
  if (netState === 'off') out.push(t('offline')); else if (n) out.push(t('unsavedN', { n: num(n) }));
  if (CFG.game.maintenance) out.push(t('maintNote'));
  else if (CFG.game.paused) out.push(t('pausedNote'));
  if (SEC === 'mishkah' && !PROFILE) {
    if (S.state === 'grace') out.push(t('graceNote', { date: fmtWhen(CFG.game.finalClose) }));
    if (S.state === 'completed' || S.state === 'finalized') out.push(t('endNote'));
  }
  return out.map(m => `<div class="banner glass">${esc(m)}</div>`).join('');
}

// ════════════════════════════════════════════════════════════════════
// ديمة — private
// ════════════════════════════════════════════════════════════════════
function viewDima() {
  if (UI.dima.view === 'stats') return viewStats();
  return hero() + weekStrip() + dimaTasks() +
    `<div class="row wrap links-row"><button class="btn secondary sm" data-act="dview" data-v="stats">${svg('chart')} ${T('statsMore')}</button></div>`;
}
// today's required personal daily tasks (the same numbers as the count beside جدول المتابعة)
// the top card always falls to the left; the one beneath rises; the fallen card settles back behind it (a loop)
let flipBusy = false;
function flipCards(b) {
  if (flipBusy) return;
  const top = b.querySelector('.scard[data-pos="front"]'), under = b.querySelector('.scard[data-pos="back"]'); if (!top || !under) return;
  UI.dima.card = UI.dima.card ? 0 : 1; b.dataset.card = UI.dima.card;
  b.setAttribute('aria-label', t(UI.dima.card ? 'cardToStreak' : 'cardToProgress'));
  if (reduced()) { top.dataset.pos = 'back'; under.dataset.pos = 'front'; return; }
  flipBusy = true;
  top.classList.add('falling'); under.dataset.pos = 'front';
  setTimeout(() => {
    top.classList.add('notrans'); top.classList.remove('falling'); top.dataset.pos = 'back'; top.style.opacity = '0';
    void top.offsetWidth; top.classList.remove('notrans'); top.style.opacity = '';   // fades back in, behind
    flipBusy = false;
  }, 470);
}
function todayNums() { const td = today(), main = DT.filter(x => x.kind === 'daily' && x.date === td && !x.optional); const dn = main.filter(x => x.done).length; return { dn, all: main.length, left: main.length - dn }; }
// two squares: quote (physical right) · stacked cards (physical left). RTL grid → first child is on the right.
function hero() {
  const q = S.dima.quote, st = S.dima.streak, d = todayNums(), p = pct(d.dn, d.all), card = UI.dima.card || 0;
  const len = (q?.text || '').length, qs = len <= 26 ? 'q-l' : len <= 64 ? 'q-m' : 'q-s';
  const quote = q?.text ? `<section class="sq hero-quote glass">
      <blockquote class="quote ${qs}" ${EDIT ? 'data-q="1"' : ''}>${esc(q.text)}</blockquote>${q.author ? `<div class="src">${esc(q.author)}</div>` : ''}</section>`
    : `<section class="sq hero-quote glass empty-q"></section>`;
  const C = 2 * Math.PI * 30;
  const dots = i => `<span class="dots" aria-hidden="true"><i class="${i === 0 ? 'on' : ''}"></i><i class="${i === 1 ? 'on' : ''}"></i></span>`;
  return `<div class="hero">${quote}
    <div class="sq cards-wrap"><button class="cards" data-act="flip" data-card="${card}" aria-label="${esc(t(card ? 'cardToStreak' : 'cardToProgress'))}">
      <span class="scard c2 glass" data-bump="today" data-pos="${card ? 'front' : 'back'}"><span class="pring" style="--c:${C.toFixed(1)};--o:${(C * (1 - p / 100)).toFixed(1)}">
          <svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30"/><circle class="v" cx="36" cy="36" r="30"/></svg><b class="num">${num(p)}%</b></span>
        <span class="lbl">${T('todayCard')}</span>
        <span class="sub num">${d.all ? esc(t('doneOf', { n: num(d.dn), m: num(d.all) })) : esc(t('noTasks'))}</span>
        <span class="sub2 num">${d.all ? (d.left ? esc(t('leftN', { n: num(d.left) })) : esc(t('allDoneToday'))) : ''}</span>${dots(1)}</span>
      <span class="scard c1 glass" data-bump="streak" data-pos="${card ? 'back' : 'front'}"><img class="px orange" src="${esc(IM('orange', 'img/orange.webp'))}"${imgAttr('orange')} alt="">
        <span class="lbl">${T('streak')}</span>
        <span class="val num">${st.cur ? esc(daysAr(st.cur)) : '0'}</span>${st.cur ? '' : `<span class="sub">${T('streakStart')}</span>`}${dots(0)}</span>
    </button></div></div>`;
}
// week overview — also the date selector (history up to today; future days are not selectable)
function weekStrip() {
  const W = WEEKS[UI.dima.week] || S.dima.week; if (!W) return '';
  const td = today();
  const days = W.days.map(d => {
    const sel = d.date === UI.dima.sel, can = d.date <= td && d.status !== 'upcoming';
    return `<button class="wday st-${d.status} ${d.date === td ? 'today' : ''}" ${can ? `data-act="sel" data-v="${d.date}"` : 'disabled'} aria-pressed="${sel}"
      aria-label="${esc(fmtDate(d.date) + ' · ' + t('st_' + d.status))}"><span class="wd">${esc(fmtWd(d.date))}</span><span class="dn">${num(+d.date.slice(8))}</span><i class="dot"></i></button>`;
  }).join('');
  return `<section class="week glass"><div class="week-head"><h2>${T('weekTitle')}</h2>
      <div class="row"><button class="icon-btn sm" data-act="week" data-v="-7" ${W.hasPrev ? '' : 'disabled'} aria-label="${esc(t('prevWeek'))}">${svg('right')}</button>
      <span class="tiny muted">${esc(fmtDate(W.start))} – ${esc(fmtDate(addDays(W.start, 6)))}</span>
      <button class="icon-btn sm" data-act="week" data-v="7" ${W.hasNext ? '' : 'disabled'} aria-label="${esc(t('nextWeek'))}">${svg('left')}</button></div></div>
    <div class="wdays">${days}</div>
    <div class="legend tiny">${['done', 'partial', 'pending', 'missed', 'upcoming'].map(s => `<span><i class="dot st-${s}"></i>${T('st_' + s)}</span>`).join('')}</div></section>`;
}
function dState(x) {
  const n = now();
  if (n < x.opens) return 'upcoming';
  if (n < x.closes) return x.done ? 'completed' : (x.kind === 'daily' && x.date < today() ? 'pending' : 'active');
  return x.done ? 'archived-done' : 'archived-missed';
}
function mState(x) {
  const n = now();
  if (n < x.opens) return 'upcoming';
  if (n < x.closes) return x.done ? 'completed' : 'active';
  if (n < CFG.game.finalClose && S.state !== 'finalized') return x.done ? 'completed' : 'late';
  return x.done ? 'archived-done' : 'archived-missed';
}
const sortT = (a, b) => a.sort - b.sort || a.id - b.id;
function group(title, cls, list, rowFn, extra = '') {
  return list.length ? `<div class="group ${cls}"><div class="group-title">${title}${extra}</div><div class="tasks">${list.sort(sortT).map(rowFn).join('')}</div></div>` : '';
}
function dimaTasks() {
  const td = today(), n = now(), sel = UI.dima.sel, isToday = sel === td;
  let h = '', main = [];
  if (isToday) {
    const pend = DT.filter(x => x.kind === 'daily' && x.date < td && n < x.closes && n >= x.opens);
    const daily = DT.filter(x => x.kind === 'daily' && x.date === td);
    const bonus = DT.filter(x => x.kind === 'bonus' && n >= x.opens && n < x.closes);
    main = daily.filter(x => !x.optional);
    const pc = pend.length ? Math.min(...pend.map(x => x.closes)) : 0;
    h += group(T('pendingTitle'), 'pending', pend, dRowHtml, `<span class="end">${T('pendingCloses')} <span class="countdown" data-cd="${pc}">${fmtLeft(pc - n)}</span></span>`);
    h += group(T('todayHabits'), 'daily', daily, dRowHtml);
    h += group(T('bonus'), 'bonus', bonus, dRowHtml, `<span class="tag">${T('optional')}</span>`);
  } else {
    const daily = DT.filter(x => x.kind === 'daily' && x.date === sel);
    const bonus = DT.filter(x => x.kind === 'bonus' && x.date === sel);
    main = daily.filter(x => !x.optional);
    const editable = daily.some(x => n < x.closes);
    h += group(T('todayHabits'), 'daily', daily, dRowHtml, editable ? '' : `<span class="end">${T('readOnly')}</span>`);
    h += group(T('bonus'), 'bonus', bonus, dRowHtml, `<span class="tag">${T('optional')}</span>`);
  }
  const dn = main.filter(x => x.done).length;
  const head = `<div class="tasks-head"><h2>${isToday ? T('dayTasks') : esc(fmtDate(sel))}</h2>
    ${main.length ? `<span class="count-chip num" aria-label="${esc(t('doneOf', { n: num(dn), m: num(main.length) }))}"><i style="--v:${pct(dn, main.length)}"></i>${esc(t('dayProgress', { n: num(dn), m: num(main.length) }))}</span>` : ''}</div>`;
  return `<section class="tasks-card glass-light">${head}${h || `<div class="empty">${T('noTasks')}</div>`}</section>`;
}
function dRowHtml(x) { return taskRow(x, 'd', dState(x), ''); }
function taskRow(x, p, st, right) {
  const open = st === 'active' || st === 'pending' || st === 'completed' || st === 'late';
  const blocked = CFG.game.paused || CFG.game.maintenance || (p === 'm' && S.state === 'finalized');
  const done = st === 'completed' || st === 'archived-done';
  const cls = ['task', x.kind, st === 'late' ? 'late' : '', done ? 'done' : '', st === 'pending' ? 'pending' : '', st.startsWith('archived') ? 'archived' : '', x.unsaved ? 'unsaved' : ''].join(' ');
  const meta = [];
  if (st.startsWith('archived')) meta.push(esc(st === 'archived-done' ? t('completed') : t('notDone')));
  else if (st === 'late') meta.push(esc(t('lateLabel', { n: num(x.late) })));
  else if (p === 'm' && now() >= x.closes) meta.push(esc(t('earned', { n: num(x.awarded ?? x.points) })));
  else if (x.kind !== 'daily' || p === 'm') meta.push(`${esc(t('closesIn'))} <span class="countdown" data-cd="${x.closes}">${fmtLeft(x.closes - now())}</span>`);
  if (x.category) meta.push(esc(x.category));
  if (x.unsaved) meta.push(`<span class="unsaved-badge">${BUSY.has(p + x.id) ? esc(t('saving')) : esc(t('unsaved'))}</span>`);
  const ctl = open && !blocked
    ? `<button class="check" role="checkbox" aria-checked="${x.done}" data-act="toggle" data-v="${p}${x.id}" aria-label="${esc(x.title)}">${svg('check', 'stroke-width="3"')}</button>`
    : done ? `<span class="check static" role="img" aria-label="${esc(t('completed'))}">${svg('check', 'stroke-width="3"')}</span>`
    : `<span class="lock" aria-label="${esc(t('closed'))}">${svg('lock')}</span>`;
  return `<div class="${cls}" data-task="${p}${x.id}">${ctl}<div class="body"><div class="title">${esc(x.title)}</div>
    ${x.desc ? `<div class="desc">${esc(x.desc)}</div>` : ''}${meta.length ? `<div class="meta">${meta.join(' · ')}</div>` : ''}</div>${right}</div>`;
}

// personal statistics (private; only released tasks count)
function viewStats() {
  const st = S.dima.streak, s = S.dima.stats, W = WEEKS[UI.dima.week] || S.dima.week;
  const wDone = W ? W.days.reduce((a, d) => a + (d.status === 'upcoming' ? 0 : d.done), 0) : 0, wAll = W ? W.days.reduce((a, d) => a + (d.status === 'upcoming' ? 0 : d.total), 0) : 0;
  const tiles = [[st.cur, 'curStreak', true], [st.longest, 'longest'], [pct(s.requiredDone, s.required) + '%', 'completion'], [s.done, 'tasksDone'], [st.success, 'successDays']];
  return `<button class="btn ghost sm back" data-act="dview" data-v="home">→ ${T('back')}</button>
    <h1>${T('statsTitle')}</h1><p class="small muted" style="margin-top:4px">${T('statsPrivate')}</p>
    <div class="stat-grid">${tiles.map(([v, k, o]) => `<div class="stat glass ${o ? 'orange' : ''}"><b>${typeof v === 'number' ? num(v) : esc(v)}</b><span>${T(k)}</span></div>`).join('')}</div>
    ${weekStrip()}
    <section class="glass-light pad"><div class="row" style="justify-content:space-between"><h2>${T('weekProgress')}</h2><b class="num">${num(wDone)} / ${num(wAll)}</b></div>
      <div class="progress" style="margin-top:10px"><i style="width:${pct(wDone, wAll)}%"></i></div></section>
    <section class="glass-light pad"><h2>${T('habitsTitle')}</h2><div class="habits">${(s.habits || []).map(hb => {
      const p = pct(hb.done, hb.released);
      return `<div class="habit"><div class="row" style="justify-content:space-between"><b>${esc(hb.title)}</b><span class="num">${num(p)}%</span></div>
        <div class="progress"><i style="width:${p}%"></i></div>
        <div class="tiny muted">${num(hb.done)} / ${num(hb.released)}${hb.editable ? ' · ' + esc(t('provisional', { n: num(hb.editable) })) : ''}</div></div>`;
    }).join('') || `<div class="empty">${T('noTasks')}</div>`}</div><p class="tiny faint">${T('finalNote')}</p></section>
    ${historyHtml()}`;
}
// past days, newest first: every released personal task of that day and whether it was done
function historyHtml() {
  const td = today(), days = {};
  for (const x of DT) if (x.date <= td && x.kind === 'daily') (days[x.date] ||= []).push(x);
  const keys = Object.keys(days).sort().reverse();
  return `<section class="glass-light pad"><h2>${T('historyTitle')}</h2>${keys.length ? `<div class="history">${keys.map(k => {
    const l = days[k].sort(sortT), req = l.filter(x => x.kind === 'daily' && !x.optional), dn = req.filter(x => x.done).length;
    const stt = !req.length ? 'none' : dn === req.length ? 'done' : dn ? 'partial' : (now() < Math.max(...req.map(x => x.closes)) ? 'pending' : 'missed');
    return `<details class="hday"><summary><i class="dot st-${stt}"></i><span class="grow">${esc(fmtDate(k))}${k === td ? ' · ' + esc(t('todayWord')) : ''}</span><b class="num">${num(dn)} / ${num(req.length)}</b></summary>
      <ul>${l.map(x => `<li class="${x.done ? 'ok' : ''}">${x.done ? svg('check', 'stroke-width="3"') : '<i class="o"></i>'}<span>${esc(x.title)}</span></li>`).join('')}</ul></details>`;
  }).join('')}</div>` : `<div class="empty">${T('historyNone')}</div>`}</section>`;
}

// ════════════════════════════════════════════════════════════════════
// مشكاه — competition
// ════════════════════════════════════════════════════════════════════
function viewMishkah() {
  if (!S.me.joined) return mishkahJoin();
  const M = S.mishkah, me = myRank(), n = now();
  let h = `<section class="m-hero"><div class="m-stat glass"><img class="px m-ico star" src="${esc(IM('star', 'img/px-star.webp'))}"${imgAttr('star')} alt=""><b class="num" data-count="pts">${num(M.points)}</b><span>${T('myPoints')}</span></div>
    <div class="m-stat glass"><img class="px m-ico medal" src="${esc(IM('medal', 'img/px-medal.webp'))}"${imgAttr('medal')} alt=""><b class="num">${me ? '#' + num(me) : '—'}</b><span>${T('rank')}</span></div>${partnerCard()}</section>`;
  if (t('announce') || EDIT) h += `<div class="banner glass-light announce${t('announce') ? '' : ' ann-empty'}">${T('announce')}</div>`;
  if (S.state === 'pre') {
    h += `<section class="glass pad center"><h2>${T('preTitle')}</h2><div class="pre-count" data-cd-big="${dayStartMs(CFG.game.start)}">${bigCountdown(dayStartMs(CFG.game.start) - now())}</div>
      <p class="small muted" style="margin:12px 0 0">${T('preNote')}</p></section>`;
  }
  if (S.me.mode === 'pair' && M.pair?.status !== 'confirmed') h += `<div class="section-title"><h2>${T('pairTitle')}</h2></div>${pairPanel()}`;
  else if (S.me.mode === 'individual' && S.state !== 'finalized') h += `<div class="glass-light pad row wrap want-pair"><span class="grow small">${T('wantPair')}</span><button class="btn secondary sm" data-act="join" data-v="pair">${T('toPair')}</button></div>`;
  const open = MT.filter(x => n >= x.opens && n < x.closes), past = MT.filter(x => n >= x.closes);
  const lateOpen = past.filter(x => mState(x) === 'late'), pastRest = past.filter(x => mState(x) !== 'late');
  const mRowHtml = x => { const st = mState(x), v = x.done ? (x.awarded ?? x.points) : st === 'late' ? x.late : x.points;
    return taskRow(x, 'm', st, `<div class="pts ${st === 'late' || (x.done && x.awarded != null && x.awarded < x.points) ? 'late' : ''}">+${num(v)}</div>`); };
  h += `<section class="tasks-card glass-light comp"><div class="tasks-head"><h2>${T('compTasks')}</h2></div>
    ${open.length ? `<div class="tasks">${open.sort(sortT).map(mRowHtml).join('')}</div>` : `<div class="empty">${T('noComp')}</div>`}
    ${lateOpen.length ? group(T('lateGroup'), 'late', lateOpen, mRowHtml) : ''}
    ${pastRest.length ? `<button class="disclose" data-act="archive" aria-expanded="${UI.mishkah.showArchive}">${T(S.state === 'finalized' || n >= CFG.game.finalClose ? 'compArchive' : 'donePast')} (${num(pastRest.length)}) ${svg('chev')}</button>
      ${UI.mishkah.showArchive ? `<div class="tasks">${pastRest.sort((a, b) => b.closes - a.closes).map(mRowHtml).join('')}</div>` : ''}` : ''}</section>`;
  h += viewRace();
  return h;
}
function mishkahJoin() {
  const pre = S.state !== 'finalized';
  return `<section class="m-join glass pad"><h1>${T('mJoinTitle')}</h1><p class="muted">${T('mJoinD')}</p>
    <div class="m-me"><img class="av" src="${esc(avUrl(S.me.avatar))}" alt=""><b>${esc(S.me.name)}</b></div>
    <button class="choice" data-act="join" data-v="individual"><b>${T('modeInd')}</b><span class="small muted">${T('modeIndD')}</span></button>
    <button class="choice" data-act="join" data-v="pair" ${pre ? '' : 'disabled'}><b>${T('modePair')}</b><span class="small muted">${pre ? T('modePairD') : T('pairsLockedNote')}</span></button>
    <div id="joinErr"></div></section>`;
}
function bigCountdown(ms) {
  ms = Math.max(0, ms); const s = Math.floor(ms / 1000);
  const parts = [[Math.floor(s / 86400), 'يوم'], [Math.floor(s % 86400 / 3600), 'ساعة'], [Math.floor(s % 3600 / 60), 'دقيقة']];
  return parts.map(([v, l]) => `<div><b>${num(v)}</b><span class="tiny">${l}</span></div>`).join('');
}
function partnerCard() {
  const P = S.mishkah.pair; if (P?.status !== 'confirmed') return '';
  const p = P.members.find(m => m.id !== S.me.id); if (!p) return '';
  return `<div class="m-stat glass partner"><img src="${esc(avUrl(p.avatar))}" alt=""><div><div class="tiny muted">${T('pairTitle')}</div><b>${esc(p.name)}</b>
    <div class="tiny muted">${num(p.points)} ${esc(t('points'))} · ${esc(t('partnerToday', { n: num(p.today) }))}</div></div></div>`;
}
// ثنائي panel
function pairPanel() {
  const P = S.mishkah.pair, O = S.mishkah.outgoing;
  if (P?.status === 'confirmed') return '';
  if (S.state === 'finalized') return `<div class="note">${T('pairLocked')}</div>`;
  if (P?.status === 'pending' && P.mine) {
    return `<div class="glass pad stack">
      <p class="center small muted" style="margin:0">${T('shareCode')}</p><div class="code-box">${esc(P.code || '······')}</div>
      <div class="row" style="justify-content:center"><button class="btn sm" data-act="copyCode" data-v="${esc(P.code || '')}">${T('copy')}</button>
        <button class="btn secondary sm" data-act="regen">${T('newCode')}</button><button class="btn ghost sm" data-act="cancelPair">${T('cancelPair')}</button></div>
      ${P.request ? `<div class="glass-light pad row"><img class="av" src="${esc(avUrl(P.request.avatar))}" alt="" style="height:52px">
          <div class="grow"><b>${esc(t('requestFrom', { name: P.request.name }))}</b></div>
          <button class="btn sm" data-act="answer" data-v="1">${T('accept')}</button><button class="btn secondary sm" data-act="answer" data-v="0">${T('decline')}</button></div>`
        : `<p class="center small muted" style="margin:0">${T('waitingPartner')}</p>`}<div id="pairErr"></div></div>`;
  }
  if (O) {
    return `<div class="glass pad center stack"><img class="av" src="${esc(avUrl(O.avatar))}" alt="" style="height:80px">
      <p style="margin:0">${esc(t('waitingAccept', { name: O.name }))}</p><div><button class="btn secondary sm" data-act="withdraw">${T('withdraw')}</button></div><div id="pairErr"></div></div>`;
  }
  const L = PAIRUI.lookup;
  return `<button class="choice" data-act="createPair"><b>${T('createPair')}</b><span class="small muted">${T('createPairD')}</span></button>
    <div class="choice" style="cursor:default"><b>${T('joinPair')}</b><span class="small muted">${T('joinPairD')}</span>
      <form id="joinForm" class="row" style="margin-top:10px"><input class="input grow" id="fJoin" maxlength="6" dir="ltr" autocomplete="off" placeholder="ABC234" value="${esc(PAIRUI.code || '')}" style="text-transform:uppercase;letter-spacing:.15em;text-align:center">
        <button class="btn sm" type="submit">${T('check')}</button></form>
      ${L ? `<div class="row" style="margin-top:12px"><img class="av" src="${esc(avUrl(L.avatar))}" alt="" style="height:52px"><div class="grow"><b>${esc(t('codeOf', { name: L.name }))}</b>
        ${L.busy ? `<div class="tiny muted">${T('codeBusyNote')}</div>` : ''}</div>
        <button class="btn sm" data-act="requestJoin" ${L.busy ? 'disabled' : ''}>${T('sendRequest')}</button></div>` : ''}</div>
    <div class="center"><button class="btn ghost sm" data-act="join" data-v="individual">${T('toInd')}</button></div><div id="pairErr"></div>`;
}

// race & leaderboard (only مشكاه participants and their competition points)
const rowsOf = () => (BOARD?.rows || []).map(r => ({ id: r[0], name: r[1], avatar: r[2], points: r[3], pair: r[4], mode: r[5] }));
function units(tab) {
  const rows = rowsOf(), pairs = new Map(), out = [];
  for (const r of rows) {
    if (r.pair) { if (!pairs.has(r.pair)) { const u = { key: r.pair, pair: true, members: [] }; pairs.set(r.pair, u); out.push(u); } pairs.get(r.pair).members.push(r); }
    else out.push({ key: r.id, pair: false, ind: r.mode !== 'pair', members: [r] });
  }
  for (const u of out) u.score = u.members.reduce((s, m) => s + m.points, 0) / u.members.length;
  const list = out.filter(u => tab === 'all' || (tab === 'pairs' ? u.pair : u.ind));
  return ranked(list.sort((a, b) => b.score - a.score));
}
function ranked(list) { let r = 0, prev = null; list.forEach((u, i) => { if (u.score !== prev) { r = i + 1; prev = u.score; } u.rank = r; }); return list; }   // ties share a rank
function playerRanks() { return ranked(rowsOf().map(r => ({ ...r, score: r.points })).sort((a, b) => b.score - a.score)); }
function myRank() { return playerRanks().find(r => r.id === S.me.id)?.rank; }
const isMine = u => u.members.some(m => m.id === S.me.id);
const trackMax = () => Math.max(1, CFG.track?.max || 1);
function trackHtml(list) {
  const max = trackMax(), p = v => Math.min(1, v / max).toFixed(4);
  const ticks = [.25, .5, .75].map(f => `<span class="t${f * 100}" style="right:calc(46px + (100% - 46px) * ${f})">${num(Math.round(max * f))}</span>`).join('');
  const lanes = list.map(u => `<div class="lane ${u.pair ? 'pair' : ''} ${isMine(u) ? 'mine' : ''}" data-unit="${esc(u.key)}">
      <div class="rk"><b>${num(u.rank)}</b></div><div class="run">
      ${u.members.map((m, i) => `<div class="runner ${m.id === S.me.id ? 'me' : ''} ${u.pair && i === 0 ? 'top' : ''}" data-runner="${esc(m.id)}" style="--p:${p(m.points)}">
        <img src="${esc(avUrl(m.avatar))}" alt="" loading="lazy"><span class="tag">${esc(m.name)}<small>${num(m.points)}</small></span></div>`).join('')}</div></div>`).join('');
  return `<div class="track-wrap"><div class="track-head"><span class="h-start">${T('start_')}</span>${ticks}<span class="h-finish">${T('finish')}</span></div>
    <div class="track-scroll">${lanes}</div></div>`;
}
function viewRace() {
  if (!BOARD) return `<div class="loading small">${esc(t('loading'))}</div>`;
  const tab = UI.mishkah.tab, list = units(tab);
  const tabs = [['all', 'tabAll'], ['ind', 'tabInd'], ['pairs', 'tabPairs']], ti = tabs.findIndex(x => x[0] === tab);
  const board = tab === 'pairs' ? list : tab === 'all' ? playerRanks() : list.map(u => ({ ...u.members[0], rank: u.rank, score: u.score }));
  const q = UI.mishkah.search.trim();
  const partnerId = S.mishkah.pair?.status === 'confirmed' ? S.mishkah.pair.members.find(m => m.id !== S.me.id)?.id : null;
  const rowsH = board.filter(r => !q || (r.members ? r.members.some(m => m.name.includes(q)) : r.name.includes(q))).map(r => {
    if (r.members) {   // pair entry, ranked by the average of the two
      return `<div class="board-row ${isMine(r) ? 'me' : ''}" data-row="${esc(r.key)}"><div class="rank">${num(r.rank)}</div>
        <div class="avs">${r.members.map(m => `<img src="${esc(avUrl(m.avatar))}" alt="">`).join('')}</div>
        <div><b>${r.members.map(m => esc(m.name)).join(' و ')}</b><div class="tiny muted">${r.members.map(m => num(m.points)).join(' · ')}</div></div>
        <div class="center"><div class="score">${num(Math.round(r.score * 10) / 10)}</div><div class="tiny muted">${T('avgPts')}</div></div></div>`;
    }
    return `<div class="board-row ${r.id === S.me.id ? 'me' : r.id === partnerId ? 'partner' : ''}" data-row="${esc(r.id)}"><div class="rank">${num(r.rank)}</div>
      <img src="${esc(avUrl(r.avatar))}" alt=""><div><b>${esc(r.name)}</b></div><div class="score">${num(r.points ?? r.score)}</div></div>`;
  }).join('');
  return `<div class="section-title"><h2>${T('track')}</h2></div>
    <div class="seg" role="tablist" data-n="3" data-i="${ti}"><span class="seg-ind"></span>${tabs.map(([k, l]) => `<button role="tab" data-act="rtab" data-v="${k}" aria-pressed="${tab === k}">${T(l)}</button>`).join('')}</div>
    ${list.length ? trackHtml(list) : `<div class="empty">${T('noOne')}</div>`}
    <div class="section-title"><h2>${T('board')}</h2></div>
    <div class="search"><input class="input" id="raceSearch" placeholder="${esc(t('search'))}" value="${esc(UI.mishkah.search)}" maxlength="24">
      <button class="btn secondary" data-act="findMe">${T('findMe')}</button></div>
    <div class="board glass-light">${rowsH || `<div class="empty">${T('noOne')}</div>`}</div>`;
}
function findMe() {
  const lane = app.querySelector('.track-scroll .lane.mine'), sc = app.querySelector('.track-scroll');
  if (lane && sc) { sc.scrollTo({ top: lane.offsetTop - sc.clientHeight / 2 + lane.offsetHeight / 2, behavior: reduced() ? 'auto' : 'smooth' }); lane.classList.add('flash'); }
  const pid = S.mishkah.pair?.status === 'confirmed' ? S.mishkah.pair.id : null;
  const row = app.querySelector(`.board-row[data-row="${CSS.escape(UI.mishkah.tab === 'pairs' && pid ? pid : S.me.id)}"]`);
  if (row) { setTimeout(() => row.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }), 350); row.classList.add('flash'); }
}

// ── my account (general profile, opened from the circle in the header) ──
function viewProfile() {
  const th = document.documentElement.dataset.theme === 'night' ? 'night' : 'day';
  return `<button class="btn ghost sm back" data-act="closeProfile">→ ${T('back')}</button>
    <section class="glass pad profile-head"><div class="big-av"><img src="${esc(avUrl(S.me.avatar))}" alt=""></div><h1>${esc(S.me.name)}</h1>
      <div class="tiny faint" dir="ltr">@${esc(S.me.username)}</div>
      <button class="btn secondary sm" style="margin-top:12px" data-act="editProfile">${T('editProfile')}</button></section>
    <div class="section-title"><h2>${T('modeLabel')}</h2><span class="chip">${S.me.joined ? T(S.me.mode === 'pair' ? 'modePair' : 'modeInd') : T('notJoined')}</span></div>
    <div class="section-title"><h2>${T('theme')}</h2></div>
    <div class="seg" data-n="2" data-i="${th === 'day' ? 0 : 1}"><span class="seg-ind"></span><button data-act="setTheme" data-v="day" aria-pressed="${th === 'day'}">${T('dayMode')}</button><button data-act="setTheme" data-v="night" aria-pressed="${th === 'night'}">${T('night')}</button></div>
    <button class="btn secondary block" style="margin-top:22px" data-act="logout">${T('logout')}</button>`;
}
function editProfile() {
  ONB.editAv = S.me.avatar;
  sheet(`<h2 style="margin-bottom:12px">${T('editProfile')}</h2><form id="profForm"><label class="label" for="fPName">${T('nameLabel')}</label>
    <input class="input" id="fPName" maxlength="24" value="${esc(S.me.name)}"><div style="margin:14px 0" id="profAv">${avatarGrid(S.me.avatar)}</div>
    <div class="row"><button type="button" class="btn ghost" data-act="closeSheet">${T('back')}</button><button class="btn grow" type="submit">${T('save')}</button></div><div id="profErr"></div></form>`);
  document.getElementById('profForm').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = ev.target.querySelector('[type=submit]'); b.disabled = true;
    try {
      await rpc('set_profile', { p_display_name: ev.target.fPName.value, p_avatar: ONB.editAv !== S.me.avatar ? ONB.editAv : null });
      closeSheet(); await loadState(); await loadBoard().catch(() => {}); render();
    } catch (e) { b.disabled = false; showErr('profErr', e); }
  });
}

function renderAdmin() {
  app.innerHTML = `<div class="auth"><div class="auth-box glass-panel center">${brand()}<h2>${T('adminTitle')}</h2>
    <p class="muted small">${T('adminNote')}</p><div class="row" style="justify-content:center"><a class="btn" href="controller.html">لوحة التحكم</a>
    <button class="btn secondary" data-act="logout">${T('logout')}</button></div></div></div>`;
}

// ── sheets, toasts, celebrations ──
function sheet(html) { closeSheet(); const d = document.createElement('div'); d.className = 'sheet-bg'; d.id = 'sheet'; d.innerHTML = `<div class="sheet glass-strong" role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(d); d.querySelector('button,input')?.focus(); }
function closeSheet() { const s = document.getElementById('sheet'); if (!s) return; if (reduced()) return s.remove(); s.classList.add('out'); setTimeout(() => s.remove(), 180); s.id = ''; }
function toast(msg) {
  const host = document.getElementById('toasts'), el = document.createElement('div'); el.className = 'toast glass-strong'; el.textContent = msg; host.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
const CELEB = []; let celebShowing = false;
function celebrate(c) { CELEB.push(c); if (!celebShowing) nextCeleb(); }
function nextCeleb() {
  const c = CELEB.shift(); if (!c) { celebShowing = false; return; }
  celebShowing = true;
  const host = document.getElementById('toasts'), el = document.createElement('div');
  el.className = 'celebrate glass-strong'; el.setAttribute('role', 'status');
  el.innerHTML = `${c.img ? `<img class="px" src="${esc(c.img)}" alt="">` : ''}<div class="grow"><div class="big">${esc(c.big)}</div><div class="msg">${esc(c.msg)}</div></div>`;
  host.appendChild(el);
  let gone = false; const close = () => { if (gone) return; gone = true; el.classList.add('out'); setTimeout(() => { el.remove(); nextCeleb(); }, reduced() ? 0 : 350); };
  el.addEventListener('click', close); setTimeout(close, 2600);
}
function streakMessage(streak) {
  const ms = CFG.messages || [];
  const m = ms.find(x => x[0] === streak) || ms.find(x => x[0] == null);
  const txt = m ? m[1] : t('streakCheer');
  return txt.replace(/\{(\w+)\}/g, (all, k) => ({ streak: num(streak), days: daysAr(streak), streak_days: streakPhrase(streak), player_name: S.me.name, longest: num(S.dima.streak.longest) }[k] ?? all));
}
function bump(key) { if (reduced()) return; const el = app.querySelector(`[data-bump="${key}"]`); if (el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } }
function countUp(from, to) {   // animated point counter
  const el = app.querySelector('[data-count="pts"]'); if (!el || from === to || reduced()) return;
  const t0 = performance.now(), dur = 600;
  const step = ts => { const k = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = num(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(step); };
  el.textContent = num(from); requestAnimationFrame(step);
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
}

// ── completing tasks (optimistic UI, safe offline queue; "saved" only after the server confirms) ──
const findTask = key => (key[0] === 'd' ? DT : MT).find(k => k.id === +key.slice(1));
function toggleTask(key, sure) {
  const x = findTask(key); if (!x || EDIT) return;
  const st = key[0] === 'm' ? mState(x) : dState(x); if (!['active', 'pending', 'completed', 'late'].includes(st)) return;
  if (key[0] === 'm' && x.done && !sure && now() >= x.closes && (x.awarded ?? x.points) > x.late) {
    return sheet(`<h2>${T('uncheckTitle')}</h2><p class="muted">${esc(t('uncheckLate', { a: num(x.awarded ?? x.points), l: num(x.late) }))}</p>
      <div class="row"><button class="btn secondary grow" data-act="closeSheet">${T('keep')}</button><button class="btn grow" data-act="unYes" data-v="${key}">${T('uncheckYes')}</button></div>`);
  }
  x.done = !x.done; x.unsaved = true; QUEUE[key] = x.done; saveQueue();
  const row = app.querySelector(`[data-task="${key}"]`);
  render();
  if (x.done && !reduced()) app.querySelector(`[data-task="${key}"] .check`)?.classList.add('pop');
  if (!BUSY.has(key)) flushOne(key);
}
async function flushOne(key) {
  if (!(key in QUEUE)) return;
  if (!navigator.onLine) { setNet('off'); return; }
  const want = QUEUE[key], id = +key.slice(1), dima = key[0] === 'd'; BUSY.add(key);
  const { data, error } = await sb.rpc(dima ? 'dima_complete' : 'mishkah_complete', { p_instance: id, p_done: want });
  BUSY.delete(key);
  const x = findTask(key);
  if (error) {
    if (isNet(error)) { setNet('off'); render(); return; }
    delete QUEUE[key]; saveQueue(); toast(errMsg(error));
    try { await loadState(); } catch (e) {} render(); return;
  }
  if (netState === 'off') setNet('on');
  if (QUEUE[key] !== want) return flushOne(key);           // tapped again while saving
  delete QUEUE[key]; saveQueue();
  if (x) { x.done = data.done; x.unsaved = false; }
  if (dima) {
    const st = S.dima.streak; st.cur = data.streak; st.longest = data.longest; st.success = data.success;
    S.dima.stats = data.stats; if (data.week) WEEKS[data.week.start] = data.week;
    if (data.changed && data.streak > data.streakBefore) celebrate({ img: IM('orange', 'img/orange.webp'), big: streakPhrase(data.streak), msg: streakMessage(data.streak) });
    render();
    if (data.streak !== data.streakBefore) bump('streak');
    bump('today');
  } else {
    const before = S.mishkah.points; S.mishkah.points = data.points; if (x) x.awarded = data.awarded ?? null;
    const meRow = BOARD?.rows?.find(r => r[0] === S.me.id); if (meRow) meRow[3] = data.points;
    if (data.v) lastV = data.v;
    render(); countUp(before, data.points);
  }
}
async function flushQueue() { for (const key of Object.keys(QUEUE)) if (!BUSY.has(key)) await flushOne(key); }
function setNet(s) { if (netState === s) return; netState = s; const h = document.getElementById('hdr'); if (h && S && S.me.role !== 'admin') { h.innerHTML = topBar(); document.getElementById('banners').innerHTML = banners(); } }
addEventListener('online', () => { setNet('on'); flushQueue(); poll(true); });
addEventListener('offline', () => setNet('off'));

// ── light polling (no Realtime: far under the free limits) ──
// board_version every 45 s (tiny); race_board only when مشكاه changed and you are in مشكاه;
// my_state every 5 min or at day change. Nothing runs while hidden or after 5 idle minutes.
// ديمة changes never bump the board version, so they never trigger leaderboard traffic.
const IDLE_MS = 5 * 60e3;
async function poll(force) {
  if (!S || S.me.role === 'admin' || document.hidden || EDIT) return;
  if (!force && Date.now() - lastInteract > IDLE_MS) return;
  try {
    const pairWait = (S.mishkah.pair?.status === 'pending' && S.mishkah.pair.mine) || S.mishkah.outgoing;
    const bv = await rpc('board_version');
    SKEW = bv.now - Date.now();
    let changed = false;
    if (bv.today !== S.today || Date.now() - lastStateAt > 5 * 60e3 || pairWait) { await loadState(); changed = true; }
    if (Date.now() - lastCfgAt > 15 * 60e3) { await loadConfig(); changed = true; }
    if (bv.v !== lastV && S.me.joined && SEC === 'mishkah') { await loadBoard(); changed = true; }
    if (qCount()) flushQueue();
    if (changed && !document.getElementById('sheet') && !isTyping() && S.me.onboarded) render();
  } catch (e) { /* shown via the status dot */ }
}
const isTyping = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
let pollTimer = null;
function schedule() {
  clearTimeout(pollTimer);
  const pairWait = S?.mishkah && ((S.mishkah.pair?.status === 'pending' && S.mishkah.pair.mine) || S.mishkah.outgoing);
  pollTimer = setTimeout(async () => { await poll(); schedule(); }, pairWait ? 8000 : 45000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastInteract = Date.now(); poll(true); } });
for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart']) addEventListener(ev, () => { const idle = Date.now() - lastInteract > IDLE_MS; lastInteract = Date.now(); if (idle) poll(true); }, { passive: true });

// 1-second tick: countdowns, day change, tasks closing
let tickBusy = false;
setInterval(() => {
  if (!S || document.hidden || EDIT) return;
  for (const el of app.querySelectorAll('[data-cd]')) el.textContent = fmtLeft(+el.dataset.cd - now());
  for (const el of app.querySelectorAll('[data-cd-big]')) el.innerHTML = bigCountdown(+el.dataset.cdBig - now());
  const g = gameDate(now());
  if (S.today && g > S.today && !tickBusy && Date.now() - lastStateAt > 30e3) {
    tickBusy = true; const wasToday = UI.dima.sel === S.today;
    loadState().then(() => { if (wasToday) UI.dima.sel = today(); UI.dima.week = S.dima?.week?.start; render(); }, () => {}).finally(() => tickBusy = false);
  }
  if (app.querySelector('.task') && [...app.querySelectorAll('[data-cd]')].some(el => +el.dataset.cd <= now()) && !isTyping()) render();   // something just closed
}, 1000);

// ── forms that need their own listeners ──
function bindForms() {
  document.getElementById('joinForm')?.addEventListener('submit', async ev => {
    ev.preventDefault(); const code = ev.target.fJoin.value.trim().toUpperCase(); PAIRUI.code = code;
    try { PAIRUI.lookup = await rpc('lookup_invite', { p_code: code }); render(); } catch (e) { PAIRUI.lookup = null; render(); showErr('pairErr', e); }
  });
  const inp = document.getElementById('raceSearch');
  inp?.addEventListener('input', () => { UI.mishkah.search = inp.value; const pos = inp.selectionStart; render(); const n = document.getElementById('raceSearch'); n.focus(); n.setSelectionRange(pos, pos); });
}

// ── one click handler for everything ──
document.addEventListener('click', onClick);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
async function onClick(e) {
  if (EDIT) {   // visual editor: clicking a text opens it in the controller
    const plain = document.body.classList.contains('plain');
    const ie = e.target.closest('[data-img]');
    if (ie && !plain) { e.preventDefault(); e.stopPropagation(); parent.postMessage({ type: 'dima-edit', key: '__img:' + ie.dataset.img }, location.origin); return; }
    const te = e.target.closest('[data-t]'), qe = e.target.closest('[data-q]');
    if ((te || qe) && !plain) { e.preventDefault(); e.stopPropagation(); parent.postMessage({ type: 'dima-edit', key: te ? te.dataset.t : '__quote', value: te ? t(te.dataset.t) : S.dima.quote?.text }, location.origin); return; }
  }
  if (e.target.id === 'sheet') return closeSheet();
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const v = b.dataset.v, act = b.dataset.act;
  const run = async (fn, errBox = 'pairErr') => { b.disabled = true; try { await fn(); } catch (er) { showErr(errBox, er); } finally { b.disabled = false; } };
  switch (act) {
    case 'reload': return location.reload();
    case 'authtab': AUTH_TAB = v; return renderAuth();
    case 'sec': return switchSection(v);
    case 'profile': if (!PROFILE) UI[SEC].scroll = scrollY; PROFILE = true; render(); return scrollTo(0, 0);
    case 'closeProfile': PROFILE = false; render(); return scrollTo(0, UI[SEC].scroll || 0);
    case 'dview': UI.dima.view = v; render(); return scrollTo(0, 0);
    case 'toggle': return toggleTask(v);
    case 'sel': UI.dima.sel = v; return render();
    case 'week': {
      const W = WEEKS[UI.dima.week] || S.dima.week, start = addDays(W.start, +v);
      if (EDIT) return;
      if (!WEEKS[start]) { try { WEEKS[start] = await rpc('dima_week', { p_day: start }); } catch (er) { return toast(errMsg(er)); } }
      UI.dima.week = WEEKS[start].start; return render();
    }
    case 'rtab': UI.mishkah.tab = v; return render();
    case 'archive': UI.mishkah.showArchive = !UI.mishkah.showArchive; return render();
    case 'findMe': return findMe();
    case 'flip': return flipCards(b);
    case 'unYes': closeSheet(); return toggleTask(v, true);
    case 'closeSheet': return closeSheet();
    case 'theme': case 'setTheme': {
      const th = act === 'setTheme' ? v : (document.documentElement.dataset.theme === 'night' ? 'day' : 'night');
      document.documentElement.dataset.theme = th; localStorage.setItem('dima-theme', th); return S && S.me.role !== 'admin' ? render() : renderAuth();
    }
    case 'logout': await sb.auth.signOut(); S = null; BOARD = null; ONB = {}; PROFILE = false; return renderAuth();
    case 'editProfile': return editProfile();
    case 'pickAv':
      if (b.closest('#profAv')) { ONB.editAv = v; b.parentElement.querySelectorAll('.avatar-btn').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
      ONB.avatar = v; return renderOnboarding();
    case 'onbDone': return run(async () => {
      await rpc('set_profile', { p_display_name: null, p_avatar: ONB.avatar || S.me.avatar }); ONB = {};
      await loadState(); SEC = 'dima'; render();
    }, 'onbErr');
    case 'join': return run(async () => { await rpc('join_mishkah', { p_mode: v }); await loadState(); await loadBoard().catch(() => {}); render(); schedule(); }, 'joinErr');
    case 'createPair': return run(async () => { await rpc('create_pair'); await loadState(); render(); schedule(); });
    case 'regen': return run(async () => { await rpc('regenerate_invite'); await loadState(); render(); });
    case 'cancelPair': return run(async () => { await rpc('cancel_pair'); await loadState(); render(); });
    case 'answer': return run(async () => { await rpc('answer_join', { p_accept: v === '1' }); await loadState(); await loadBoard().catch(() => {}); render(); });
    case 'requestJoin': return run(async () => { await rpc('request_join', { p_code: PAIRUI.code }); PAIRUI = {}; await loadState(); await loadBoard().catch(() => {}); render(); schedule(); toast(t('joined')); });
    case 'withdraw': return run(async () => { await rpc('withdraw_request'); await loadState(); render(); });
    case 'copyCode':
      try { await navigator.clipboard.writeText(v); toast(t('copied')); }
      catch (er) { const r = document.createRange(); const box = app.querySelector('.code-box'); if (box) { r.selectNodeContents(box); getSelection().removeAllRanges(); getSelection().addRange(r); } }
      return;
  }
}

// ════════════════════════════════════════════════════════════════════
// visual editor preview (only inside the controller page, only for a controller session):
// shows the real screens with sample data; nothing here is saved by this page.
// ════════════════════════════════════════════════════════════════════
async function startEditPreview(session) {
  let me = null;
  if (session) { try { me = await rpc('my_state'); } catch (e) {} }
  if (me?.me?.role !== 'admin') { app.innerHTML = '<div class="loading">للإشراف فقط.</div>'; return; }
  const td = today(), d = (k, n) => addDays(td, n), ms = x => dayStartMs(x);
  S = { now: now(), today: td, state: 'active', v: 1,
    me: { id: 'me', username: 'sample', name: 'نورة', avatar: AVS()[0]?.id, role: 'player', onboarded: true, mode: 'pair', joined: true },
    dima: { quote: { text: 'فَاسْتَبِقُوا الْخَيْرَاتِ', author: 'البقرة 148' }, streak: { cur: 4, longest: 6, success: 9, failed: 1, pending: 1 },
      stats: { done: 23, required: 28, requiredDone: 23, editable: 3, habits: [{ title: 'ورد الصباح', kind: 'daily', released: 12, done: 11, editable: 2 }] },
      achievements: [{ id: 1, name: 'برتقالة', image: 'achievements/orange.webp', unlockedAt: new Date().toISOString(), condition: 'streak', threshold: 3 }, { id: 2, name: 'أسبوع كامل', condition: 'perfect_week', threshold: 1 }],
      week: { start: d(0, -3), hasPrev: true, hasNext: false, days: [-3, -2, -1, 0, 1, 2, 3].map(k => ({ date: d(0, k), status: k < -1 ? 'done' : k === -1 ? 'partial' : k === 0 ? 'pending' : 'upcoming', done: 1, total: 2 })) } },
    mishkah: { points: 40, pair: { id: 'p', status: 'confirmed', members: [{ id: 'me', name: 'نورة', avatar: AVS()[0]?.id, points: 40, today: 1 }, { id: 'x', name: 'سارة', avatar: AVS()[1]?.id, points: 30, today: 0 }] } } };
  DT = [[1, 'daily', d(0, -1), ms(d(0, -1)), ms(d(0, 1)), 'ورد الصباح', '', null, 1, false], [2, 'daily', td, ms(td), ms(d(0, 2)), 'ورد الصباح', 'خمس دقائق بعد الفجر', null, 1, true],
        [3, 'daily', td, ms(td), ms(d(0, 2)), 'ذكر المساء', '', null, 2, false], [5, 'bonus', td, ms(td), ms(d(0, 3)), 'مهمة إضافية', '', null, 1, false]].map(dRow);
  MT = [[9, 'weekly', d(0, -2), ms(d(0, -2)), ms(d(0, 5)), 'حفظ سورة الملك ١–٥', '', null, 1, true, 10, 5, 10], [10, 'weekly', d(0, -2), ms(d(0, -2)), ms(d(0, 5)), 'حفظ سورة الملك ٦–١٠', '', null, 2, false, 10, 5, null],
        [11, 'weekly', d(0, -9), ms(d(0, -9)), ms(d(0, -2)), 'حفظ الدعاء الأول', '', null, 1, false, 10, 5, null]].map(mRow);
  CFG.game.finalClose = ms(d(0, 30));
  BOARD = { v: 1, rows: [['me', 'نورة', AVS()[0]?.id, 40, 'p', 'pair'], ['x', 'سارة', AVS()[1]?.id, 30, 'p', 'pair'], ['y', 'مريم', AVS()[2]?.id, 55, null, 'individual']] };
  UI.dima.sel = td; UI.dima.week = S.dima.week.start; WEEKS[S.dima.week.start] = S.dima.week;
  addEventListener('message', ev => {
    if (ev.origin !== location.origin || ev.source !== parent) return;
    const m = ev.data || {};
    if (m.type === 'dima-content') { EDIT_CONTENT = m.content || {}; }
    if (m.type === 'dima-appearance') applyAppearance(m.appearance);
    if (m.type === 'dima-plain') { document.body.classList.toggle('plain', !!m.on); return; }
    if (m.type === 'dima-view') { if (m.sec) SEC = m.sec; if (m.view) UI.dima.view = m.view; PROFILE = !!m.profile; if (m.theme) document.documentElement.dataset.theme = m.theme; if (m.quote) S.dima.quote = m.quote; }
    if (m.auth) { S.__auth = true; renderAuth(); return; }
    render();
  });
  document.body.classList.add('editing');
  parent.postMessage({ type: 'dima-ready', texts: TXT }, location.origin);
  render();
}

sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT' && S && !EDIT) { S = null; renderAuth(); } });
boot().then(schedule);
})();
