// 구글 연결: 로그인(토큰), 드라이브 동기화, 캘린더 일정 읽기.
// 서버가 없는 웹앱이라 구글의 '토큰 방식'을 쓴다. 토큰은 약 1시간 뒤 만료되고,
// 새 토큰은 사용자가 버튼을 눌러야 받을 수 있다.
import { GOOGLE_CLIENT_ID } from './config.js';
import * as db from './db.js';

const SCOPE_DRIVE = 'https://www.googleapis.com/auth/drive.file';
const SCOPE_CAL = 'https://www.googleapis.com/auth/calendar.readonly';
const FOLDER_NAME = '데일리 허니';
const TOKEN_KEY = 'dh_token';
const FOLDER_KEY = 'dh_folder';
export const LARGE_UPLOAD = 20 * 1024 * 1024; // 20MB 넘는 파일은 '지금 올리기'를 눌렀을 때만 올림

let tokenClient = null;
let gisLoading = null;

export function isConfigured() {
  return !!GOOGLE_CLIENT_ID && !GOOGLE_CLIENT_ID.startsWith('여기에');
}

function loadGis() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  if (gisLoading) return gisLoading;
  gisLoading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { gisLoading = null; reject(new Error('구글 로그인 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')); };
    document.head.appendChild(s);
  });
  return gisLoading;
}

export function preload() {
  loadGis().catch(() => {});
}

function savedToken() {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
    if (t && t.access_token && t.expires_at > Date.now() + 60 * 1000) return t;
  } catch (e) { /* 무시 */ }
  return null;
}

export function connectionState() {
  const t = savedToken();
  let everConnected = false;
  try { everConnected = !!localStorage.getItem('dh_connected'); } catch (e) { /* 무시 */ }
  return { valid: !!t, everConnected, calendar: !!(t && t.scope && t.scope.includes(SCOPE_CAL)) };
}

// 반드시 버튼 클릭 안에서 호출해야 팝업이 막히지 않는다.
export async function connect({ withCalendar = false } = {}) {
  if (!isConfigured()) throw new Error('아직 구글 클라이언트 ID가 설정되지 않았어요. js/config.js 를 확인해 주세요.');
  await loadGis();
  const scope = withCalendar ? `${SCOPE_DRIVE} ${SCOPE_CAL}` : SCOPE_DRIVE;
  return new Promise((resolve, reject) => {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope,
      include_granted_scopes: true,
      callback: (resp) => {
        if (resp.error) { reject(new Error('구글 연결이 취소되었거나 실패했어요.')); return; }
        const t = {
          access_token: resp.access_token,
          expires_at: Date.now() + (Number(resp.expires_in) || 3600) * 1000,
          scope: resp.scope || scope
        };
        try {
          localStorage.setItem(TOKEN_KEY, JSON.stringify(t));
          localStorage.setItem('dh_connected', '1');
        } catch (e) { /* 무시 */ }
        resolve(t);
      },
      error_callback: () => reject(new Error('구글 연결 창이 닫혔어요.'))
    });
    const prompt = connectionState().everConnected ? '' : 'consent';
    tokenClient.requestAccessToken({ prompt });
  });
}

export function disconnect() {
  const t = savedToken();
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem('dh_connected');
    localStorage.removeItem(FOLDER_KEY);
  } catch (e) { /* 무시 */ }
  if (t && window.google && window.google.accounts) {
    window.google.accounts.oauth2.revoke(t.access_token, () => {});
  }
}

class AuthError extends Error {}
export { AuthError };

async function api(url, options = {}) {
  const t = savedToken();
  if (!t) throw new AuthError('구글 연결이 만료됐어요. 다시 연결해 주세요.');
  const headers = Object.assign({}, options.headers || {}, { Authorization: `Bearer ${t.access_token}` });
  const res = await fetch(url, Object.assign({}, options, { headers }));
  if (res.status === 401) {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* 무시 */ }
    throw new AuthError('구글 연결이 만료됐어요. 다시 연결해 주세요.');
  }
  if (!res.ok) {
    let msg = `구글 서버 오류 (${res.status})`;
    try { const j = await res.json(); if (j.error && j.error.message) msg += `: ${j.error.message}`; } catch (e) { /* 무시 */ }
    throw new Error(msg);
  }
  return res;
}

async function folderId() {
  let id = null;
  try { id = localStorage.getItem(FOLDER_KEY); } catch (e) { /* 무시 */ }
  if (id) return id;
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const r = await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`);
  const j = await r.json();
  if (j.files && j.files.length) {
    id = j.files[0].id;
  } else {
    const c = await api('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' })
    });
    id = (await c.json()).id;
  }
  try { localStorage.setItem(FOLDER_KEY, id); } catch (e) { /* 무시 */ }
  return id;
}

async function listFiles(type) {
  const folder = await folderId();
  const q = encodeURIComponent(`'${folder}' in parents and trashed=false and appProperties has { key='dhType' and value='${type}' }`);
  const out = [];
  let pageToken = '';
  do {
    const r = await api(`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,mimeType,size,appProperties)${pageToken ? '&pageToken=' + pageToken : ''}`);
    const j = await r.json();
    out.push(...(j.files || []));
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}

function multipartBody(metadata, content, contentType) {
  const boundary = 'dh' + Math.random().toString(36).slice(2);
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(metadata),
    `\r\n--${boundary}\r\nContent-Type: ${contentType}\r\n\r\n`,
    content,
    `\r\n--${boundary}--`
  ]);
  return { body, type: `multipart/related; boundary=${boundary}` };
}

function entryJson(e) {
  return JSON.stringify({
    id: e.id, ts: e.ts || 0, createdAt: e.createdAt, updatedAt: e.updatedAt,
    title: e.title || '', body: e.body || '', mediaIds: e.mediaIds || [], deleted: !!e.deleted
  });
}

async function pushEntry(e) {
  const meta = { appProperties: { dhType: 'entry', dhId: e.id, dhUpdated: String(e.updatedAt) } };
  if (!e.remoteId) {
    meta.name = `entry-${e.id}.json`;
    meta.parents = [await folderId()];
    meta.mimeType = 'application/json';
  }
  const mp = multipartBody(meta, entryJson(e), 'application/json');
  const url = e.remoteId
    ? `https://www.googleapis.com/upload/drive/v3/files/${e.remoteId}?uploadType=multipart&fields=id`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
  const r = await api(url, { method: e.remoteId ? 'PATCH' : 'POST', headers: { 'Content-Type': mp.type }, body: mp.body });
  const j = await r.json();
  return j.id;
}

// 재개 가능 업로드: 세션 주소를 받은 뒤 파일을 보낸다.
async function pushMedia(m) {
  const ext = (m.mime.split('/')[1] || 'bin').split(';')[0];
  const meta = {
    name: `media-${m.id}.${ext}`,
    parents: [await folderId()],
    mimeType: m.mime,
    appProperties: { dhType: 'media', dhId: m.id, dhKind: m.kind }
  };
  const start = await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': m.mime, 'X-Upload-Content-Length': String(m.blob.size) },
    body: JSON.stringify(meta)
  });
  const location = start.headers.get('Location');
  if (!location) throw new Error('업로드 주소를 받지 못했어요.');
  const put = await fetch(location, { method: 'PUT', headers: { 'Content-Type': m.mime }, body: m.blob });
  if (!put.ok) throw new Error(`사진·영상 업로드 실패 (${put.status})`);
  const j = await put.json();
  return j.id;
}

async function deleteRemote(remoteId) {
  try {
    await api(`https://www.googleapis.com/drive/v3/files/${remoteId}`, { method: 'DELETE' });
  } catch (e) {
    if (e instanceof AuthError) throw e;
    // 이미 지워진 파일 등은 무시
  }
}

// 동기화. includeLarge=true 이면 20MB 넘는 사진·영상도 올린다.
export async function sync({ includeLarge = false, onProgress = () => {} } = {}) {
  const stats = { up: 0, down: 0, waiting: 0 };

  // 1) 받아오기: 드라이브의 글 목록과 비교
  onProgress('드라이브 확인 중…');
  const remoteEntries = await listFiles('entry');
  for (const f of remoteEntries) {
    const ap = f.appProperties || {};
    const local = await db.getEntry(ap.dhId);
    const remoteUpdated = Number(ap.dhUpdated || 0);
    if (local && local.updatedAt >= remoteUpdated) {
      if (!local.remoteId) { local.remoteId = f.id; await db.putEntry(local); }
      continue;
    }
    const r = await api(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`);
    const data = await r.json();
    await db.putEntry(Object.assign({}, data, { remoteId: f.id, dirty: false }));
    stats.down++;
  }

  const remoteMedia = await listFiles('media');
  for (const f of remoteMedia) {
    const ap = f.appProperties || {};
    const local = await db.getMedia(ap.dhId);
    if (!local) {
      await db.putMedia({
        id: ap.dhId, kind: ap.dhKind || (f.mimeType.startsWith('video') ? 'video' : 'image'),
        mime: f.mimeType, size: Number(f.size || 0), blob: null, remoteId: f.id, dirty: false, deleted: false
      });
    } else if (!local.remoteId) {
      local.remoteId = f.id; local.dirty = false; await db.putMedia(local);
    }
  }

  // 2) 올리기: 사진·영상 먼저, 그다음 글
  const media = await db.allMedia();
  for (const m of media) {
    if (m.deleted) {
      if (m.remoteId) await deleteRemote(m.remoteId);
      await db.deleteMediaRecord(m.id);
      continue;
    }
    if (!m.dirty || !m.blob) continue;
    if (m.blob.size > LARGE_UPLOAD && !includeLarge) { stats.waiting++; continue; }
    onProgress(`사진·영상 올리는 중… (${Math.round(m.blob.size / 1024 / 1024)}MB)`);
    m.remoteId = await pushMedia(m);
    m.dirty = false;
    await db.putMedia(m);
    stats.up++;
  }

  const entries = await db.allEntries({ includeDeleted: true });
  for (const e of entries) {
    if (!e.dirty) continue;
    onProgress('글 올리는 중…');
    e.remoteId = await pushEntry(e);
    e.dirty = false;
    await db.putEntry(e);
    stats.up++;
  }
  try { localStorage.setItem('dh_last_sync', String(Date.now())); } catch (err) { /* 무시 */ }
  return stats;
}

// 다른 기기에서 올린 사진·영상은 처음 볼 때 내려받는다.
export async function downloadMedia(m) {
  const r = await api(`https://www.googleapis.com/drive/v3/files/${m.remoteId}?alt=media`);
  const blob = await r.blob();
  m.blob = blob;
  m.size = blob.size;
  await db.putMedia(m);
  return m;
}

export async function storageQuota() {
  const r = await api('https://www.googleapis.com/drive/v3/about?fields=storageQuota');
  const j = await r.json();
  return j.storageQuota || null;
}

// 캘린더 일정(기본 캘린더). 삼성 캘린더에서 구글 계정 캘린더에 저장한 일정이 여기에 보인다.
export async function calendarEvents(startDate, endDate) {
  const params = new URLSearchParams({
    timeMin: startDate.toISOString(),
    timeMax: endDate.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250'
  });
  const r = await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`);
  const j = await r.json();
  return (j.items || []).map((it) => ({
    title: it.summary || '(제목 없음)',
    allDay: !!(it.start && it.start.date),
    start: (it.start && (it.start.dateTime || it.start.date)) || ''
  }));
}
