// 데일리 허니 — 화면과 동작
import * as db from './db.js';
import * as drive from './drive.js';

const $app = document.getElementById('app');
const VIDEO_WARN_SEC = 180;               // 3분 넘는 영상은 경고
const ENTRY_WARN_BYTES = 100 * 1024 * 1024; // 한 글 합계 100MB 넘으면 경고
const PHOTO_MAX = 1600;                    // 사진 긴 변 1600px
const PHOTO_QUALITY = 0.8;                 // JPEG 화질 80%

const THEMES = {
  pastel: { name: '파스텔', bg: '#FFF8EC', soft: '#FFF1D9', line: '#F1E3C8', colors: ['#F6C35B', '#FFB8A0', '#9FDCC2', '#C9B6F2', '#FFC4D6'] },
  tropical: { name: '트로피칼', bg: '#FFFBF0', soft: '#FFF0C2', line: '#F3E2B3', colors: ['#FFC93C', '#FF6F59', '#2EC4B6', '#7BD389', '#FF8FB1'] },
  cozy: { name: '포근한', bg: '#F7F1E8', soft: '#EFE4D2', line: '#E5D7C0', colors: ['#E8B96A', '#D9A48F', '#A9C3A1', '#B9AEDB', '#E3C3A8'] }
};

const state = {
  calMonth: firstOfMonth(new Date()),
  calSelected: dateKey(new Date()),
  events: {},
  editor: null,
  split: null,
  mergeSel: new Set(),
  syncing: false,
  syncMsg: '',
  installPrompt: null,
  quota: null
};

// ---------- 작은 도구들 ----------
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pad(n) { return String(n).padStart(2, '0'); }
function dateKey(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function firstOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function nowLocal() { const d = new Date(); return `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function parseKey(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); }
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
function fmtDate(key) { const d = parseKey(key); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`; }
function fmtTime(createdAt) {
  const [hh, mm] = createdAt.slice(11, 16).split(':').map(Number);
  return `${hh < 12 ? '오전' : '오후'} ${hh % 12 || 12}:${pad(mm)}`;
}
function fmtBytes(n) {
  if (!n) return '0MB';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))}KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)}MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1)}GB`;
}
function fmtDur(sec) { if (!sec && sec !== 0) return ''; const s = Math.round(sec); return `${Math.floor(s / 60)}:${pad(s % 60)}`; }
function byCreatedDesc(a, b) {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  return (b.ts || 0) - (a.ts || 0); // 같은 분에 쓴 글은 나중에 쓴 글이 위로
}
function byCreatedAsc(a, b) { return -byCreatedDesc(a, b); }

const ICON = {
  gear: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  home: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 11l8-7 8 7v9H4z"/></svg>',
  cal: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  plus: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  close: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  photo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="3.5"/></svg>',
  video: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/></svg>',
  cloud: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z"/></svg>',
  warn: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/></svg>',
  scissors: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 7.5L20 18M8.5 16.5L20 6"/></svg>',
  honey: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l7 4v10l-7 4-7-4V7z"/></svg>'
};

// ---------- 테마 ----------
function loadTheme() {
  try { return Object.assign({ theme: 'pastel', accent: '#F6C35B' }, JSON.parse(localStorage.getItem('dh_theme') || '{}')); } catch (e) { return { theme: 'pastel', accent: '#F6C35B' }; }
}
function applyTheme() {
  const t = loadTheme();
  const th = THEMES[t.theme] || THEMES.pastel;
  const r = document.documentElement.style;
  r.setProperty('--bg', th.bg);
  r.setProperty('--soft', th.soft);
  r.setProperty('--line', th.line);
  r.setProperty('--accent', t.accent);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', th.bg);
}
function saveTheme(patch) {
  const t = Object.assign(loadTheme(), patch);
  try { localStorage.setItem('dh_theme', JSON.stringify(t)); } catch (e) { /* 무시 */ }
  applyTheme();
}

// ---------- 알림·대화상자 ----------
let toastTimer = null;
function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function dialog({ title, html, buttons }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-title">${esc(title)}</div>
      <div class="sheet-body">${html}</div>
      <div class="sheet-buttons">${buttons.map((b, i) => `<button type="button" class="btn ${b.primary ? 'btn-primary' : 'btn-soft'}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>
    </div>`;
    document.body.appendChild(wrap);
    const first = wrap.querySelector('.btn-primary') || wrap.querySelector('button');
    if (first) first.focus();
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b) { wrap.remove(); resolve(buttons[Number(b.dataset.i)].value); }
      else if (e.target === wrap) { wrap.remove(); resolve(null); }
    });
  });
}

// ---------- 사진·영상 ----------
let objectUrls = [];      // 지금 그리는 화면이 만든 주소
let committedUrls = [];   // 화면에 보이는 중인 주소
let lastPage = null;
function urlFor(blob) { const u = URL.createObjectURL(blob); objectUrls.push(u); return u; }

async function compressImage(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, PHOTO_MAX / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d');
    g.fillStyle = '#FFFFFF'; // 투명한 부분이 검게 변하지 않도록
    g.fillRect(0, 0, w, h);
    g.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', PHOTO_QUALITY));
    if (blob && blob.size < file.size) return blob;
  } catch (e) { /* 압축할 수 없는 형식이면 원본 사용 */ }
  return file;
}

function videoDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const u = URL.createObjectURL(file);
    v.preload = 'metadata';
    v.onloadedmetadata = () => { const d = v.duration; URL.revokeObjectURL(u); resolve(isFinite(d) ? d : 0); };
    v.onerror = () => { URL.revokeObjectURL(u); resolve(0); };
    v.src = u;
  });
}

function thumb(m, cls = 'thumb') {
  if (!m) return '';
  if (m.blob) {
    const u = urlFor(m.blob);
    if (m.kind === 'video') {
      return `<div class="${cls}"><video src="${u}#t=0.1" muted playsinline preload="metadata" aria-hidden="true"></video><span class="badge">${fmtDur(m.duration) || '영상'}</span></div>`;
    }
    return `<div class="${cls}"><img src="${u}" alt="" loading="lazy"></div>`;
  }
  return `<div class="${cls} cloud" aria-label="드라이브에 있는 ${m.kind === 'video' ? '영상' : '사진'}">${ICON.cloud}</div>`;
}

// ---------- 동기화 ----------
let syncTimer = null;
function scheduleSync() {
  clearTimeout(syncTimer);
  if (!drive.isConfigured() || !drive.connectionState().valid) return;
  syncTimer = setTimeout(() => runSync({ quiet: true }), 1500);
}

async function runSync({ includeLarge = false, quiet = false } = {}) {
  if (state.syncing) return;
  if (!drive.connectionState().valid) { if (!quiet) toast('구글 연결이 만료됐어요. 다시 연결해 주세요.'); render(); return; }
  state.syncing = true;
  let lock = null;
  try {
    if (includeLarge && navigator.wakeLock) { try { lock = await navigator.wakeLock.request('screen'); } catch (e) { /* 무시 */ } }
    const stats = await drive.sync({ includeLarge, onProgress: (m) => { state.syncMsg = m; updateSyncLine(); } });
    if (!quiet || stats.down) toast(stats.waiting ? `동기화 완료 · 큰 파일 ${stats.waiting}개는 대기 중` : '동기화 완료');
  } catch (e) {
    toast(e.message || '동기화하지 못했어요.');
  } finally {
    if (lock) { try { await lock.release(); } catch (e) { /* 무시 */ } }
    state.syncing = false;
    state.syncMsg = '';
    render();
  }
}

function updateSyncLine() {
  const el = document.getElementById('sync-line');
  if (el && state.syncMsg) el.textContent = state.syncMsg;
}

async function pendingInfo() {
  const media = await db.allMedia();
  const pending = media.filter((m) => m.dirty && m.blob && !m.deleted);
  const large = pending.filter((m) => m.blob.size > drive.LARGE_UPLOAD);
  return { count: pending.length, large: large.length, largeBytes: large.reduce((s, m) => s + m.blob.size, 0) };
}

async function syncBanner() {
  if (!drive.isConfigured()) return '';
  const cs = drive.connectionState();
  if (!cs.everConnected) return '';
  if (state.syncing) return `<div class="banner"><span id="sync-line">${esc(state.syncMsg || '동기화 중…')}</span></div>`;
  if (!cs.valid) return `<div class="banner"><span>구글 연결이 만료됐어요</span><button type="button" class="btn btn-small" data-action="reconnect">다시 연결</button></div>`;
  const p = await pendingInfo();
  if (p.large) return `<div class="banner"><span>업로드 대기 ${p.large}개 · ${fmtBytes(p.largeBytes)}</span><button type="button" class="btn btn-small" data-action="sync-large">지금 올리기</button></div>`;
  return '';
}

// ---------- 캘린더 일정 ----------
function calendarOn() {
  try { return drive.connectionState().calendar && !localStorage.getItem('dh_cal_off'); } catch (e) { return false; }
}
async function eventsFor(monthDate) {
  const key = dateKey(monthDate).slice(0, 7);
  if (!calendarOn() || !drive.connectionState().valid) return state.events[key] || [];
  if (state.events[key]) return state.events[key];
  try {
    const start = firstOfMonth(monthDate);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    state.events[key] = await drive.calendarEvents(start, end);
  } catch (e) {
    state.events[key] = [];
  }
  return state.events[key];
}
function eventDateKey(ev) { return ev.allDay ? ev.start.slice(0, 10) : dateKey(new Date(ev.start)); }
function eventTime(ev) {
  if (ev.allDay) return '하루 종일';
  const d = new Date(ev.start);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function eventsHtml(list) {
  return list.map((ev) => `<div class="event">${ICON.cal}<span>${esc(eventTime(ev))} ${esc(ev.title)}</span><small>캘린더</small></div>`).join('');
}

// ---------- 화면: 홈 ----------
function nav(active) {
  return `<nav class="tabbar" aria-label="메뉴">
    <a href="#/home" class="tab ${active === 'home' ? 'on' : ''}">${ICON.home}<span>홈</span></a>
    <a href="#/new" class="fab" aria-label="새 글 쓰기">${ICON.plus}</a>
    <a href="#/calendar" class="tab ${active === 'calendar' ? 'on' : ''}">${ICON.cal}<span>달력</span></a>
  </nav>`;
}

function entryCard(e, mediaMap) {
  const media = (e.mediaIds || []).map((id) => mediaMap.get(id)).filter((m) => m && !m.deleted);
  const shown = media.slice(0, 3);
  const more = media.length - shown.length;
  return `<a href="#/entry/${esc(e.id)}" class="card">
    <div class="card-time">${esc(fmtTime(e.createdAt))}</div>
    ${e.title ? `<div class="card-title">${esc(e.title)}</div>` : ''}
    ${e.body ? `<div class="card-body">${esc(e.body)}</div>` : ''}
    ${shown.length ? `<div class="thumbs">${shown.map((m) => thumb(m)).join('')}${more > 0 ? `<div class="thumb more">+${more}</div>` : ''}</div>` : ''}
  </a>`;
}

async function viewHome() {
  const entries = (await db.allEntries()).sort(byCreatedDesc);
  const mediaMap = new Map((await db.allMedia()).map((m) => [m.id, m]));
  const today = dateKey(new Date());
  const todayEvents = (await eventsFor(new Date())).filter((ev) => eventDateKey(ev) === today);
  const groups = [];
  for (const e of entries) {
    const k = e.createdAt.slice(0, 10);
    if (!groups.length || groups[groups.length - 1].key !== k) groups.push({ key: k, list: [] });
    groups[groups.length - 1].list.push(e);
  }
  return `<div class="screen">
    <header class="top">
      <div><h1 class="brand">데일리 허니</h1><div class="sub">${esc(fmtDate(today))}</div></div>
      <a href="#/settings" class="icon-btn accent" aria-label="설정">${ICON.gear}</a>
    </header>
    ${await syncBanner()}
    <form class="quick" data-form="quick">
      <label for="quick-input" class="sr">빠른 메모</label>
      <textarea id="quick-input" rows="1" placeholder="지금 무슨 생각해?" enterkeyhint="done"></textarea>
      <button type="submit" class="btn btn-primary">저장</button>
    </form>
    ${todayEvents.length ? `<div class="events">${eventsHtml(todayEvents)}</div>` : ''}
    <main class="feed">
      ${groups.length ? groups.map((g) => `<section><h2 class="day-title">${g.key === today ? '오늘' : esc(fmtDate(g.key))} <small>${g.list.length}</small></h2>${g.list.map((e) => entryCard(e, mediaMap)).join('')}</section>`).join('')
        : '<div class="empty">아직 기록이 없어요.<br>위 칸에 지금 생각을 한 줄 남겨 보세요.</div>'}
    </main>
    ${nav('home')}
  </div>`;
}

// ---------- 화면: 달력 ----------
async function viewCalendar() {
  const month = state.calMonth;
  const y = month.getFullYear();
  const mo = month.getMonth();
  const entries = await db.allEntries();
  const mediaMap = new Map((await db.allMedia()).map((m) => [m.id, m]));
  const events = await eventsFor(month);
  const entryDays = new Set(entries.map((e) => e.createdAt.slice(0, 10)));
  const eventDays = new Set(events.map(eventDateKey));
  const startDow = new Date(y, mo, 1).getDay();
  const days = new Date(y, mo + 1, 0).getDate();
  const today = dateKey(new Date());
  let cells = '';
  for (let i = 0; i < startDow; i++) cells += '<div></div>';
  for (let d = 1; d <= days; d++) {
    const k = `${y}-${pad(mo + 1)}-${pad(d)}`;
    const cls = [k === state.calSelected ? 'sel' : '', k === today ? 'today' : ''].join(' ');
    cells += `<button type="button" class="day ${cls}" data-action="pick-day" data-date="${k}" aria-label="${mo + 1}월 ${d}일">
      <span class="num">${d}</span>
      <span class="dots">${entryDays.has(k) ? '<i class="dot diary"></i>' : ''}${eventDays.has(k) ? '<i class="dot event-dot"></i>' : ''}</span>
    </button>`;
  }
  const sel = state.calSelected;
  const selEntries = entries.filter((e) => e.createdAt.slice(0, 10) === sel).sort(byCreatedDesc);
  const selEvents = events.filter((ev) => eventDateKey(ev) === sel);
  return `<div class="screen">
    <header class="top">
      <h1 class="brand">${y}년 ${mo + 1}월</h1>
      <div class="row">
        <button type="button" class="icon-btn" data-action="month" data-delta="-1" aria-label="이전 달">${ICON.back}</button>
        <button type="button" class="icon-btn" data-action="month" data-delta="1" aria-label="다음 달">${ICON.next}</button>
      </div>
    </header>
    <div class="calendar">
      <div class="dow">${DOW.map((d, i) => `<div class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</div>`).join('')}</div>
      <div class="grid">${cells}</div>
      <div class="legend"><span><i class="dot diary"></i>다이어리</span>${calendarOn() ? '<span><i class="dot event-dot"></i>캘린더 일정</span>' : ''}</div>
    </div>
    <main class="feed">
      <h2 class="day-title">${esc(fmtDate(sel))}</h2>
      ${selEvents.length ? `<div class="events">${eventsHtml(selEvents)}</div>` : ''}
      ${selEntries.map((e) => entryCard(e, mediaMap)).join('') || '<div class="empty small">이 날의 기록이 없어요.</div>'}
      <div class="row gap">
        <a class="btn btn-soft" href="#/new/${sel}">이 날에 쓰기</a>
        ${selEntries.length >= 2 ? `<a class="btn btn-soft" href="#/merge/${sel}">이 날 글 합치기</a>` : ''}
      </div>
    </main>
    ${nav('calendar')}
  </div>`;
}

// ---------- 화면: 상세 보기 ----------
async function viewDetail(id) {
  const e = await db.getEntry(id);
  if (!e || e.deleted) return notFound();
  const media = [];
  for (const mid of e.mediaIds || []) { const m = await db.getMedia(mid); if (m && !m.deleted) media.push(m); }
  const connected = drive.connectionState().valid;
  const items = media.map((m) => {
    if (m.blob) {
      const u = urlFor(m.blob);
      return m.kind === 'video'
        ? `<video class="full" src="${u}" controls playsinline preload="metadata"></video>`
        : `<img class="full" src="${u}" alt="">`;
    }
    return `<div class="full cloud-box">${ICON.cloud}<span>드라이브에 있는 ${m.kind === 'video' ? '영상' : '사진'}${m.size ? ` · ${fmtBytes(m.size)}` : ''}</span>
      ${connected ? `<button type="button" class="btn btn-small" data-action="load-media" data-id="${esc(m.id)}">불러오기</button>` : '<small>구글을 연결하면 볼 수 있어요</small>'}</div>`;
  }).join('');
  return `<div class="screen">
    <header class="top">
      <button type="button" class="icon-btn" data-action="back" aria-label="뒤로">${ICON.back}</button>
      <div class="row gap-s">
        <a class="btn btn-soft btn-small" href="#/edit/${esc(e.id)}">수정</a>
        <a class="btn btn-soft btn-small" href="#/split/${esc(e.id)}">나누기</a>
        <button type="button" class="btn btn-soft btn-small danger" data-action="delete" data-id="${esc(e.id)}">삭제</button>
      </div>
    </header>
    <main class="detail">
      <div class="sub">${esc(fmtDate(e.createdAt.slice(0, 10)))} · ${esc(fmtTime(e.createdAt))}</div>
      ${e.title ? `<h1 class="detail-title">${esc(e.title)}</h1>` : ''}
      ${e.body ? `<div class="detail-body">${esc(e.body)}</div>` : ''}
      ${items ? `<div class="gallery">${items}</div>` : ''}
    </main>
  </div>`;
}

// ---------- 화면: 글쓰기 ----------
function draftKey(id) { return `dh_draft_${id || 'new'}`; }
function saveDraft() {
  const ed = state.editor;
  if (!ed) return;
  try { localStorage.setItem(draftKey(ed.isNew ? null : ed.id), JSON.stringify({ id: ed.id, createdAt: ed.createdAt, title: ed.title, body: ed.body, mediaIds: ed.mediaIds, addedIds: ed.addedIds, removedIds: ed.removedIds })); } catch (e) { /* 무시 */ }
}
function clearDraft(ed) { try { localStorage.removeItem(draftKey(ed.isNew ? null : ed.id)); } catch (e) { /* 무시 */ } }

async function initEditor(id, dayParam) {
  if (state.editor && state.editor.routeId === (id || 'new')) return;
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(draftKey(id)) || 'null'); } catch (e) { draft = null; }
  if (id) {
    const e = await db.getEntry(id);
    if (!e || e.deleted) { state.editor = null; return; }
    state.editor = { routeId: id, id, isNew: false, createdAt: e.createdAt, title: e.title || '', body: e.body || '', mediaIds: [...(e.mediaIds || [])], addedIds: [], removedIds: [] };
    if (draft && draft.id === id) Object.assign(state.editor, draft);
  } else {
    const createdAt = dayParam ? `${dayParam}T${nowLocal().slice(11)}` : nowLocal();
    state.editor = { routeId: 'new', id: db.uid(), isNew: true, ts: Date.now(), createdAt, title: '', body: '', mediaIds: [], addedIds: [], removedIds: [] };
    if (draft) Object.assign(state.editor, draft, { routeId: 'new', isNew: true });
  }
}

async function viewEditor() {
  const ed = state.editor;
  if (!ed) return notFound();
  const media = [];
  for (const mid of ed.mediaIds) { const m = await db.getMedia(mid); if (m) media.push(m); }
  const total = media.reduce((s, m) => s + (m.size || 0), 0);
  return `<div class="screen editor">
    <header class="top">
      <button type="button" class="icon-btn" data-action="editor-cancel" aria-label="닫기">${ICON.close}</button>
      <label class="sr" for="ed-date">날짜와 시간</label>
      <input id="ed-date" class="date-input" type="datetime-local" value="${esc(ed.createdAt)}" data-field="createdAt">
      <button type="button" class="btn btn-primary" data-action="editor-save">저장</button>
    </header>
    <main class="editor-main">
      <label class="sr" for="ed-title">제목</label>
      <input id="ed-title" class="ed-title" placeholder="제목 (선택)" value="${esc(ed.title)}" data-field="title" maxlength="120">
      <label class="sr" for="ed-body">본문</label>
      <textarea id="ed-body" class="ed-body" placeholder="오늘 어떤 하루였어?" data-field="body">${esc(ed.body)}</textarea>
      ${media.length ? `<div class="media-grid">${media.map((m) => `<div class="media-item">${thumb(m, 'thumb big')}<button type="button" class="remove" data-action="editor-remove-media" data-id="${esc(m.id)}" aria-label="빼기">${ICON.close}</button></div>`).join('')}</div>
      <div class="hint">사진·영상 ${media.length}개 · 합계 ${fmtBytes(total)} · 개수 제한 없음</div>` : ''}
    </main>
    <div class="toolbar">
      <label class="tool-btn">${ICON.photo}<span>사진</span><input type="file" accept="image/*" multiple data-file="image" class="sr"></label>
      <label class="tool-btn">${ICON.video}<span>영상</span><input type="file" accept="video/*" multiple data-file="video" class="sr"></label>
    </div>
  </div>`;
}

async function addFiles(fileList) {
  const ed = state.editor;
  if (!ed || !fileList || !fileList.length) return;
  toast('사진·영상 준비 중…');
  const prepared = [];
  for (const f of Array.from(fileList)) {
    if (f.type.startsWith('video/')) {
      const duration = await videoDuration(f);
      prepared.push({ kind: 'video', blob: f, mime: f.type || 'video/mp4', duration, name: f.name });
    } else if (f.type.startsWith('image/')) {
      const blob = await compressImage(f);
      prepared.push({ kind: 'image', blob, mime: blob.type || f.type || 'image/jpeg', duration: 0, name: f.name });
    }
  }
  if (!prepared.length) return;
  let existing = 0;
  for (const mid of ed.mediaIds) { const m = await db.getMedia(mid); if (m) existing += m.size || 0; }
  const newTotal = existing + prepared.reduce((s, p) => s + p.blob.size, 0);
  const longOnes = prepared.filter((p) => p.kind === 'video' && p.duration > VIDEO_WARN_SEC);
  let use = prepared;
  if (longOnes.length || newTotal > ENTRY_WARN_BYTES) {
    const lines = [];
    longOnes.forEach((p) => lines.push(`${fmtDur(p.duration)} 영상 · ${fmtBytes(p.blob.size)}`));
    if (newTotal > ENTRY_WARN_BYTES) lines.push(`이 글의 사진·영상 합계 ${fmtBytes(newTotal)}`);
    let quotaLine = '';
    if (drive.connectionState().valid) {
      try { const q = await drive.storageQuota(); if (q && q.limit) quotaLine = `<div class="quota-line"><span>내 구글 저장공간 남은 용량</span><b>${fmtBytes(Number(q.limit) - Number(q.usage))}</b></div>`; } catch (e) { /* 무시 */ }
    }
    const choice = await dialog({
      title: '용량이 커요',
      html: `<div class="warn-icon">${ICON.warn}</div><p>${lines.map(esc).join('<br>')}</p><p class="muted">구글에 올릴 때 데이터와 시간이 많이 들 수 있어요. 큰 파일은 '업로드 대기'로 두었다가 원할 때 올려요.</p>${quotaLine}`,
      buttons: [{ label: longOnes.length ? '긴 영상 빼기' : '취소', value: 'drop' }, { label: '그래도 넣기', value: 'keep', primary: true }]
    });
    if (choice !== 'keep') use = longOnes.length ? prepared.filter((p) => !longOnes.includes(p)) : [];
  }
  for (const p of use) {
    const m = { id: db.uid(), kind: p.kind, mime: p.mime, size: p.blob.size, duration: p.duration, blob: p.blob, remoteId: null, dirty: true, deleted: false };
    await db.putMedia(m);
    ed.mediaIds.push(m.id);
    ed.addedIds.push(m.id);
  }
  saveDraft();
  render();
}

async function saveEditor() {
  const ed = state.editor;
  if (!ed) return;
  if (!ed.title.trim() && !ed.body.trim() && !ed.mediaIds.length) { toast('내용을 조금이라도 적어 주세요.'); return; }
  const old = ed.isNew ? null : await db.getEntry(ed.id);
  const entry = Object.assign({}, old || {}, {
    id: ed.id,
    ts: (old && old.ts) || ed.ts || Date.now(),
    createdAt: ed.createdAt || nowLocal(),
    updatedAt: Date.now(),
    title: ed.title.trim(),
    body: ed.body.replace(/\s+$/, ''),
    mediaIds: ed.mediaIds,
    deleted: false,
    dirty: true,
    remoteId: old ? old.remoteId || null : null
  });
  await db.putEntry(entry);
  for (const mid of ed.removedIds) await dropMedia(mid);
  clearDraft(ed);
  state.editor = null;
  requestPersist();
  scheduleSync();
  toast('저장했어요');
  location.replace(`#/entry/${entry.id}`);
}

async function dropMedia(mid) {
  const m = await db.getMedia(mid);
  if (!m) return;
  if (m.remoteId) { m.deleted = true; m.blob = null; m.dirty = true; await db.putMedia(m); }
  else await db.deleteMediaRecord(mid);
}

async function cancelEditor() {
  const ed = state.editor;
  if (ed) {
    const changed = ed.addedIds.length || ed.removedIds.length || ed.title || ed.body;
    if (ed.isNew && changed) {
      const ok = await dialog({ title: '쓰던 글을 버릴까요?', html: '<p>저장하지 않은 내용은 사라져요.</p>', buttons: [{ label: '계속 쓰기', value: false }, { label: '버리기', value: true, primary: true }] });
      if (!ok) return;
    }
    for (const mid of ed.addedIds) await db.deleteMediaRecord(mid);
    clearDraft(ed);
  }
  state.editor = null;
  goBack();
}

// ---------- 화면: 합치기 ----------
async function viewMerge(day) {
  const list = (await db.allEntries()).filter((e) => e.createdAt.slice(0, 10) === day).sort(byCreatedAsc);
  return `<div class="screen">
    <header class="top">
      <button type="button" class="icon-btn" data-action="back" aria-label="뒤로">${ICON.back}</button>
      <h1 class="brand small">${esc(fmtDate(day))} · 합칠 글 고르기</h1>
      <span></span>
    </header>
    <p class="muted pad">같은 날 쓴 글만 합칠 수 있어요. 쓴 시간 순서대로 이어 붙이고, 사진·영상도 함께 옮겨요.</p>
    <main class="feed">
      ${list.map((e) => `<label class="pick ${state.mergeSel.has(e.id) ? 'on' : ''}">
        <input type="checkbox" data-merge="${esc(e.id)}" ${state.mergeSel.has(e.id) ? 'checked' : ''}>
        <span><span class="card-time">${esc(fmtTime(e.createdAt))}</span><span class="card-body">${esc(e.title ? e.title + ' — ' + e.body : e.body)}</span></span>
      </label>`).join('')}
      <button type="button" class="btn btn-primary wide" data-action="merge-do" data-day="${esc(day)}" ${state.mergeSel.size < 2 ? 'disabled' : ''}>${state.mergeSel.size}개 글 합치기</button>
    </main>
  </div>`;
}

async function doMerge() {
  const ids = [...state.mergeSel];
  const list = [];
  for (const id of ids) { const e = await db.getEntry(id); if (e && !e.deleted) list.push(e); }
  if (list.length < 2) return;
  list.sort(byCreatedAsc);
  const ok = await dialog({ title: `${list.length}개 글을 합칠까요?`, html: '<p>가장 먼저 쓴 글 하나로 합쳐지고, 나머지 글은 지워져요.</p>', buttons: [{ label: '취소', value: false }, { label: '합치기', value: true, primary: true }] });
  if (!ok) return;
  const base = list[0];
  const titleFrom = base.title ? base : list.find((e) => e.title);
  const parts = [base.body || ''];
  for (const e of list.slice(1)) parts.push([e === titleFrom ? '' : e.title, e.body].filter(Boolean).join('\n'));
  const now = Date.now();
  base.title = titleFrom ? titleFrom.title : '';
  base.body = parts.filter((p) => p.trim()).join('\n\n');
  base.mediaIds = list.flatMap((e) => e.mediaIds || []);
  base.updatedAt = now; base.dirty = true;
  await db.putEntry(base);
  for (const e of list.slice(1)) {
    e.deleted = true; e.mediaIds = []; e.updatedAt = now; e.dirty = true;
    await db.putEntry(e);
  }
  state.mergeSel = new Set();
  scheduleSync();
  toast('글을 합쳤어요');
  location.replace(`#/entry/${base.id}`);
}

// ---------- 화면: 나누기 ----------
function splitUnits(body) {
  const paras = (body || '').split(/\n\s*\n/).filter((p) => p.trim());
  if (paras.length > 1) return { units: paras, joiner: '\n\n' };
  return { units: (body || '').split('\n').filter((p) => p.trim()), joiner: '\n' };
}

async function viewSplit(id) {
  const e = await db.getEntry(id);
  if (!e || e.deleted) return notFound();
  if (!state.split || state.split.id !== id) state.split = { id, at: null, move: new Set() };
  const sp = state.split;
  const { units } = splitUnits(e.body);
  const media = [];
  for (const mid of e.mediaIds || []) { const m = await db.getMedia(mid); if (m && !m.deleted) media.push(m); }
  let textHtml = '';
  units.forEach((u, i) => {
    textHtml += `<div class="unit ${sp.at !== null && i > sp.at ? 'moving' : ''}">${esc(u)}</div>`;
    if (i < units.length - 1) {
      textHtml += `<button type="button" class="cut ${sp.at === i ? 'on' : ''}" data-action="split-at" data-index="${i}">${ICON.scissors}<span>${sp.at === i ? '여기서 나눠요' : '여기서 나누기'}</span></button>`;
    }
  });
  const canDo = sp.at !== null || sp.move.size > 0;
  return `<div class="screen">
    <header class="top">
      <button type="button" class="icon-btn" data-action="back" aria-label="뒤로">${ICON.back}</button>
      <h1 class="brand small">글 나누기</h1>
      <span></span>
    </header>
    <p class="muted pad">가위 버튼을 누른 곳 아래의 글이 새 글이 돼요.</p>
    <main class="feed">
      <div class="card static">${e.title ? `<div class="card-title">${esc(e.title)}</div>` : ''}${textHtml || '<div class="muted">본문이 없어요.</div>'}</div>
      ${media.length ? `<h2 class="day-title">새 글로 옮길 사진·영상</h2>
      <div class="media-grid">${media.map((m) => `<label class="media-pick ${sp.move.has(m.id) ? 'on' : ''}">${thumb(m, 'thumb big')}<input type="checkbox" data-move="${esc(m.id)}" ${sp.move.has(m.id) ? 'checked' : ''}><span class="sr">새 글로 옮기기</span></label>`).join('')}</div>` : ''}
      <button type="button" class="btn btn-primary wide" data-action="split-do" ${canDo ? '' : 'disabled'}>두 개로 나누기</button>
    </main>
  </div>`;
}

async function doSplit() {
  const sp = state.split;
  const e = await db.getEntry(sp.id);
  if (!e) return;
  const { units, joiner } = splitUnits(e.body);
  const firstBody = sp.at === null ? (e.body || '') : units.slice(0, sp.at + 1).join(joiner);
  const secondBody = sp.at === null ? '' : units.slice(sp.at + 1).join(joiner);
  const moveIds = (e.mediaIds || []).filter((id) => sp.move.has(id));
  if (!secondBody.trim() && !moveIds.length) { toast('새 글로 갈 내용이 없어요.'); return; }
  const now = Date.now();
  const created = new Date(e.createdAt);
  const later = new Date(created.getTime() + 60 * 1000);
  const newCreated = dateKey(later) === e.createdAt.slice(0, 10)
    ? `${dateKey(later)}T${pad(later.getHours())}:${pad(later.getMinutes())}` : e.createdAt;
  const newEntry = { id: db.uid(), ts: now, createdAt: newCreated, updatedAt: now, title: '', body: secondBody, mediaIds: moveIds, deleted: false, dirty: true, remoteId: null };
  e.body = firstBody;
  e.mediaIds = (e.mediaIds || []).filter((id) => !sp.move.has(id));
  e.updatedAt = now; e.dirty = true;
  await db.putEntry(e);
  await db.putEntry(newEntry);
  state.split = null;
  scheduleSync();
  toast('두 개의 글로 나눴어요');
  state.calSelected = e.createdAt.slice(0, 10);
  location.replace('#/calendar');
}

// ---------- 화면: 설정 ----------
async function viewSettings() {
  const t = loadTheme();
  const th = THEMES[t.theme] || THEMES.pastel;
  const cs = drive.connectionState();
  let google = '';
  if (!drive.isConfigured()) {
    google = '<p class="muted">구글 연결은 아직 설정 전이에요. 지금은 이 기기 안에만 저장돼요. (안내서의 \'구글 연결 설정\'을 따라 하면 켜져요.)</p>';
  } else if (!cs.everConnected) {
    google = `<p class="muted">연결하면 글과 사진·영상이 내 구글 드라이브의 '데일리 허니' 폴더에 저장돼요. 폰을 바꿔도 기록이 남아요.</p>
      <button type="button" class="btn btn-primary wide" data-action="connect">구글로 연결하기</button>`;
  } else {
    const p = await pendingInfo();
    let last = '';
    try { const ls = Number(localStorage.getItem('dh_last_sync') || 0); if (ls) { const d = new Date(ls); last = `마지막 동기화 ${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; } } catch (e) { /* 무시 */ }
    google = `<div class="list">
      <div class="list-row"><span>상태</span><b>${cs.valid ? '연결됨' : '연결 만료'}</b></div>
      ${last ? `<div class="list-row"><span>${esc(last)}</span></div>` : ''}
      <div class="list-row"><span>업로드 대기</span><b>${p.count}개${p.large ? ` (큰 파일 ${p.large}개)` : ''}</b></div>
      ${state.quota ? `<div class="list-row"><span>구글 저장공간 남은 용량</span><b>${fmtBytes(Number(state.quota.limit) - Number(state.quota.usage))}</b></div>` : ''}
    </div>
    <div class="row gap wrap">
      ${cs.valid ? '<button type="button" class="btn btn-soft" data-action="sync">지금 동기화</button>' : '<button type="button" class="btn btn-primary" data-action="reconnect">다시 연결</button>'}
      ${cs.valid && p.large ? '<button type="button" class="btn btn-soft" data-action="sync-large">큰 파일 지금 올리기</button>' : ''}
      ${cs.valid ? '<button type="button" class="btn btn-soft" data-action="quota">남은 용량 확인</button>' : ''}
    </div>
    ${p.large ? '<p class="muted">큰 파일을 올리는 동안에는 화면을 켜 두세요. 화면이 꺼지면 업로드가 멈출 수 있어요.</p>' : ''}
    <label class="switch-row"><span>캘린더 일정 보기<small>삼성 캘린더에서 구글 계정 캘린더에 저장한 일정이 보여요</small></span>
      <input type="checkbox" data-toggle="calendar" ${calendarOn() ? 'checked' : ''}></label>
    <button type="button" class="btn btn-text danger" data-action="disconnect">구글 연결 끊기</button>`;
  }
  return `<div class="screen">
    <header class="top">
      <button type="button" class="icon-btn" data-action="back" aria-label="뒤로">${ICON.back}</button>
      <h1 class="brand">꾸미기 · 설정</h1>
      <span></span>
    </header>
    <main class="settings">
      <div class="preview">
        <div class="sub">미리보기</div>
        <div class="brand small">데일리 허니</div>
        <div class="row gap-s"><div class="fake-input">지금 무슨 생각해?</div><div class="btn btn-primary">저장</div></div>
      </div>
      <h2 class="day-title">색감 테마</h2>
      <div class="theme-grid">${Object.entries(THEMES).map(([k, v]) => `<button type="button" class="theme ${k === t.theme ? 'on' : ''}" style="background:${v.bg}" data-action="theme" data-theme="${k}" aria-pressed="${k === t.theme}">
        <span class="row gap-xs">${v.colors.slice(0, 3).map((c) => `<i class="sw-mini" style="background:${c}"></i>`).join('')}</span>${esc(v.name)}</button>`).join('')}</div>
      <h2 class="day-title">포인트 색</h2>
      <div class="swatches">${th.colors.map((c) => `<button type="button" class="sw ${c.toLowerCase() === t.accent.toLowerCase() ? 'on' : ''}" style="background:${c}" data-action="accent" data-color="${c}" aria-label="포인트 색 ${c}"></button>`).join('')}
        <label class="sw custom" aria-label="직접 고르기">${ICON.plus}<input type="color" value="${esc(t.accent)}" data-color-input class="sr"></label></div>
      <p class="muted">+ 를 누르면 원하는 색을 직접 고를 수 있어요.</p>

      <h2 class="day-title">구글 연결</h2>
      ${google}

      <h2 class="day-title">기타</h2>
      <div class="row gap wrap">
        ${state.installPrompt ? '<button type="button" class="btn btn-soft" data-action="install">홈 화면에 설치</button>' : ''}
        <button type="button" class="btn btn-soft" data-action="export">내 글 내보내기 (백업 파일)</button>
      </div>
      <p class="muted">데일리 허니 1차 버전 · 광고 없음</p>
    </main>
  </div>`;
}

async function exportJson() {
  const entries = (await db.allEntries()).sort(byCreatedAsc).map((e) => ({ createdAt: e.createdAt, title: e.title, body: e.body, photosAndVideos: (e.mediaIds || []).length }));
  const blob = new Blob([JSON.stringify({ app: '데일리 허니', exportedAt: new Date().toISOString(), entries }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `daily-honey-${dateKey(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function notFound() {
  return `<div class="screen"><header class="top"><a href="#/home" class="icon-btn" aria-label="홈">${ICON.back}</a></header><div class="empty">글을 찾을 수 없어요.</div></div>`;
}

function requestPersist() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* 무시 */ }
}

function goBack() {
  if (history.length > 1) history.back(); else location.hash = '#/home';
}

// ---------- 라우터 ----------
let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  const hash = location.hash || '#/home';
  const parts = hash.replace(/^#\//, '').split('/');
  const [page, arg] = parts;
  let html;
  try {
    if (page !== 'merge') state.mergeSel = new Set();
    if (page !== 'split') state.split = null;
    if (page === 'calendar') html = await viewCalendar();
    else if (page === 'entry') html = await viewDetail(arg);
    else if (page === 'new') { await initEditor(null, arg); html = await viewEditor(); }
    else if (page === 'edit') { await initEditor(arg); html = await viewEditor(); }
    else if (page === 'merge') html = await viewMerge(arg);
    else if (page === 'split') html = await viewSplit(arg);
    else if (page === 'settings') html = await viewSettings();
    else html = await viewHome();
  } catch (e) {
    console.error(e);
    html = `<div class="screen"><div class="empty">문제가 생겼어요: ${esc(e.message)}</div></div>`;
  }
  if (seq !== renderSeq) return; // 더 새로운 화면이 그려지는 중
  $app.innerHTML = html;
  const old = committedUrls;
  committedUrls = objectUrls;
  objectUrls = [];
  old.forEach((u) => URL.revokeObjectURL(u));
  if (page !== lastPage) window.scrollTo(0, 0);
  lastPage = page;
  if (page !== 'new' && page !== 'edit' && state.editor) {
    // 글쓰기 화면을 벗어나면 편집 상태는 임시 저장본으로만 남긴다.
    state.editor = null;
  }
}

// ---------- 이벤트 ----------
$app.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  try {
    if (a === 'back') goBack();
    else if (a === 'pick-day') { state.calSelected = el.dataset.date; render(); }
    else if (a === 'month') {
      const m = state.calMonth;
      state.calMonth = new Date(m.getFullYear(), m.getMonth() + Number(el.dataset.delta), 1);
      state.calSelected = dateKey(state.calMonth);
      render();
    }
    else if (a === 'editor-save') await saveEditor();
    else if (a === 'editor-cancel') await cancelEditor();
    else if (a === 'editor-remove-media') {
      const ed = state.editor; const id = el.dataset.id;
      ed.mediaIds = ed.mediaIds.filter((x) => x !== id);
      if (ed.addedIds.includes(id)) { ed.addedIds = ed.addedIds.filter((x) => x !== id); await db.deleteMediaRecord(id); }
      else ed.removedIds.push(id);
      saveDraft(); render();
    }
    else if (a === 'delete') {
      const ok = await dialog({ title: '이 글을 지울까요?', html: '<p>사진·영상도 함께 지워지고, 되돌릴 수 없어요.</p>', buttons: [{ label: '취소', value: false }, { label: '지우기', value: true, primary: true }] });
      if (!ok) return;
      const e = await db.getEntry(el.dataset.id);
      for (const mid of e.mediaIds || []) await dropMedia(mid);
      e.deleted = true; e.mediaIds = []; e.title = ''; e.body = ''; e.updatedAt = Date.now(); e.dirty = true;
      await db.putEntry(e);
      scheduleSync();
      toast('지웠어요');
      location.replace('#/home');
    }
    else if (a === 'merge-do') await doMerge();
    else if (a === 'split-at') { const i = Number(el.dataset.index); state.split.at = state.split.at === i ? null : i; render(); }
    else if (a === 'split-do') await doSplit();
    else if (a === 'load-media') {
      el.disabled = true; el.textContent = '불러오는 중…';
      const m = await db.getMedia(el.dataset.id);
      await drive.downloadMedia(m);
      render();
    }
    else if (a === 'theme') { const k = el.dataset.theme; saveTheme({ theme: k, accent: THEMES[k].colors[0] }); render(); }
    else if (a === 'accent') { saveTheme({ accent: el.dataset.color }); render(); }
    else if (a === 'connect' || a === 'reconnect') {
      await drive.connect({ withCalendar: calendarOn() });
      toast('구글에 연결됐어요');
      state.events = {};
      await runSync();
    }
    else if (a === 'sync') await runSync();
    else if (a === 'sync-large') {
      const ok = await dialog({ title: '큰 파일을 올릴까요?', html: '<p>올리는 동안 화면을 켜 두고 앱을 닫지 마세요. 화면이 꺼지면 업로드가 멈출 수 있어요.</p>', buttons: [{ label: '나중에', value: false }, { label: '지금 올리기', value: true, primary: true }] });
      if (ok) await runSync({ includeLarge: true });
    }
    else if (a === 'quota') { state.quota = await drive.storageQuota(); render(); }
    else if (a === 'disconnect') {
      const ok = await dialog({ title: '구글 연결을 끊을까요?', html: '<p>이 기기의 글은 그대로 남고, 드라이브에 올린 글도 지워지지 않아요.</p>', buttons: [{ label: '취소', value: false }, { label: '끊기', value: true, primary: true }] });
      if (ok) { drive.disconnect(); state.events = {}; state.quota = null; render(); }
    }
    else if (a === 'export') await exportJson();
    else if (a === 'install' && state.installPrompt) { state.installPrompt.prompt(); state.installPrompt = null; render(); }
  } catch (e) {
    console.error(e);
    toast(e.message || '문제가 생겼어요.');
    if (e instanceof drive.AuthError) render();
  }
});

$app.addEventListener('input', (ev) => {
  const f = ev.target.dataset && ev.target.dataset.field;
  if (f && state.editor) { state.editor[f] = ev.target.value; saveDraft(); return; }
  if (ev.target.matches('[data-color-input]')) saveTheme({ accent: ev.target.value });
  if (ev.target.id === 'quick-input') { ev.target.style.height = 'auto'; ev.target.style.height = Math.min(ev.target.scrollHeight, 160) + 'px'; }
});

$app.addEventListener('change', async (ev) => {
  const t = ev.target;
  try {
    if (t.dataset.file) { await addFiles(t.files); t.value = ''; }
    else if (t.dataset.merge) { if (t.checked) state.mergeSel.add(t.dataset.merge); else state.mergeSel.delete(t.dataset.merge); render(); }
    else if (t.dataset.move) { if (t.checked) state.split.move.add(t.dataset.move); else state.split.move.delete(t.dataset.move); render(); }
    else if (t.matches('[data-color-input]')) render();
    else if (t.dataset.toggle === 'calendar') {
      if (t.checked) {
        try { localStorage.removeItem('dh_cal_off'); } catch (e) { /* 무시 */ }
        if (!drive.connectionState().calendar) await drive.connect({ withCalendar: true });
      } else {
        try { localStorage.setItem('dh_cal_off', '1'); } catch (e) { /* 무시 */ }
      }
      state.events = {};
      render();
    }
  } catch (e) {
    toast(e.message || '문제가 생겼어요.');
    render();
  }
});

$app.addEventListener('submit', async (ev) => {
  if (ev.target.dataset.form !== 'quick') return;
  ev.preventDefault();
  const input = ev.target.querySelector('textarea');
  const text = input.value.trim();
  if (!text) { input.focus(); return; }
  await db.putEntry({ id: db.uid(), ts: Date.now(), createdAt: nowLocal(), updatedAt: Date.now(), title: '', body: text, mediaIds: [], deleted: false, dirty: true, remoteId: null });
  requestPersist();
  scheduleSync();
  toast('저장했어요');
  await render();
  const again = document.getElementById('quick-input');
  if (again) again.focus();
});

$app.addEventListener('keydown', (ev) => {
  if (ev.target.id === 'quick-input' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
    ev.preventDefault();
    ev.target.form.requestSubmit();
  }
});

window.addEventListener('hashchange', render);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.installPrompt = e; });

// ---------- 시작 ----------
applyTheme();
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
if (drive.isConfigured()) {
  drive.preload(); // 연결 버튼을 눌렀을 때 바로 창이 뜨도록 미리 불러 둔다
  if (drive.connectionState().valid) runSync({ quiet: true });
}
