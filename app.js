const STORAGE_KEY = 'grace_church_members_v2';
const SCHEDULES_STORAGE_KEY = 'grace_church_schedules_v2';
const JOURNALS_STORAGE_KEY = 'grace_church_journals_v1';
const TITLE_STORAGE_KEY = 'grace_church_title_v1';
const CLOUD_SB_URL_KEY = 'grace_church_sb_url_v1';
const CLOUD_SB_KEY_KEY = 'grace_church_sb_key_v1';
const DEFAULT_APP_TITLE = '11구역 신상카드';
const DEFAULT_SB_URL = 'https://tntzgzknloafovcyzemx.supabase.co';
const DEFAULT_SB_KEY = 'sb_publishable_ITa1-RjKqRgJZLBIpENaXg_vBnqhfqJ';

// Auto-connect if shared link ?sb_url=...&sb_key=... is opened
(function initCloudFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const sbUrl = params.get('sb_url');
    const sbKey = params.get('sb_key');
    if (sbUrl && sbKey && /^https:\/\/.+\.supabase\.co/i.test(sbUrl.trim())) {
      localStorage.setItem(CLOUD_SB_URL_KEY, sbUrl.trim().replace(/\/+$/, ''));
      localStorage.setItem(CLOUD_SB_KEY_KEY, sbKey.trim());
      params.delete('sb_url');
      params.delete('sb_key');
      const cleanUrl = window.location.pathname + (params.toString() ? '?' + params.toString() : '');
      window.history.replaceState({}, '', cleanUrl);
    }
  } catch (e) {}
})();

let appTitle = localStorage.getItem(TITLE_STORAGE_KEY) || DEFAULT_APP_TITLE;
let sbUrl = (localStorage.getItem(CLOUD_SB_URL_KEY) || DEFAULT_SB_URL).replace(/\/+$/, '');
let sbKey = localStorage.getItem(CLOUD_SB_KEY_KEY) || DEFAULT_SB_KEY;
let members = loadMembers();
let schedules = loadSchedules();
let journals = loadJournals();
let selectedJournalId = null;
let editingJournalId = null;
let pdfPreviewMode = 'member'; // 'member' | 'journal'
const SYNC_VERSION_KEY = 'grace_church_sync_version_v1';
let syncVersion = Number(localStorage.getItem(SYNC_VERSION_KEY) || 0) || 0;

// Calendar State
const _now = new Date();
let calYear = _now.getFullYear();
let calMonth = _now.getMonth();
let calSelectedDate = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}-${String(_now.getDate()).padStart(2, '0')}`;
let editingScheduleId = null;
let selectedId = members[0]?.id || null;
let onlyNeedsVisit = false;
let memberTypeFilter = 'all'; // 'all' | 'existing' | 'new'
let searchQuery = '';
let activeTab = 'basic';

// DOM Elements
const workspaceEl = document.querySelector('.workspace');
const memberListEl = document.getElementById('memberList');
const searchInputEl = document.getElementById('searchInput');
const chkFilterNeedsVisitEl = document.getElementById('chkFilterNeedsVisit');
const memberTypeFilterEl = document.getElementById('memberTypeFilter');
const detailEmptyEl = document.getElementById('detailEmpty');
const detailContentEl = document.getElementById('detailContent');
const toastEl = document.getElementById('toast');

function loadMembers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('localStorage load error:', e);
  }
  return structuredClone(INITIAL_MEMBERS);
}

function loadSchedules() {
  try {
    const raw = localStorage.getItem(SCHEDULES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter(x => x && x.id !== '__journals__');
    }
  } catch (e) {}
  return structuredClone(INITIAL_SCHEDULES);
}

function loadJournals() {
  try {
    const raw = localStorage.getItem(JOURNALS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

// IndexedDB Unlimited Local Cache (avoids 5MB localStorage QuotaExceededError)
const IDB_NAME = 'grace_church_db';
const IDB_STORE = 'kv';

function openIdb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('IndexedDB not supported'));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

async function idbSet(key, val) {
  try {
    const db = await openIdb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('IndexedDB save warning:', e);
  }
}

function saveLocalAll() {
  idbSet('members', members);
  idbSet('schedules', schedules);
  idbSet('journals', journals);
  idbSet('syncVersion', syncVersion);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(members));
    localStorage.setItem(SCHEDULES_STORAGE_KEY, JSON.stringify(schedules));
    localStorage.setItem(JOURNALS_STORAGE_KEY, JSON.stringify(journals));
    localStorage.setItem(SYNC_VERSION_KEY, String(syncVersion));
  } catch (e) {
    // Ignore 5MB localStorage limit since IndexedDB handles unlimited local storage
  }
}

function saveMembers() {
  syncVersion = Math.max(syncVersion + 1, Date.now());
  saveLocalAll();
  return pushSharedState();
}

function applyIncomingState(data) {
  if (!data || !data.version || data.version <= syncVersion) return;
  syncVersion = data.version;
  idbSet('syncVersion', syncVersion);
  try { localStorage.setItem(SYNC_VERSION_KEY, String(syncVersion)); } catch {}
  if (data.appTitle) {
    appTitle = data.appTitle;
    localStorage.setItem(TITLE_STORAGE_KEY, appTitle);
    renderAppTitle();
  }
  if (Array.isArray(data.members)) {
    members = data.members;
    idbSet('members', members);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(members)); } catch {}
    if (!members.some(x => x.id === selectedId)) {
      selectedId = members[0]?.id || null;
    }
    const isEditingAny = !document.getElementById('basicForm').classList.contains('hidden') ||
      !document.getElementById('faithForm').classList.contains('hidden') ||
      !document.getElementById('visitForm').classList.contains('hidden') ||
      !document.getElementById('brandTitleForm').classList.contains('hidden');
    renderMemberList();
    if (!isEditingAny) renderDetail();
  }
  if (Array.isArray(data.schedules)) {
    const journalPack = data.schedules.find(x => x && x.id === '__journals__');
    if (journalPack && Array.isArray(journalPack.items)) {
      journals = journalPack.items;
      idbSet('journals', journals);
      try { localStorage.setItem(JOURNALS_STORAGE_KEY, JSON.stringify(journals)); } catch {}
      if (!document.getElementById('modalJournal').classList.contains('hidden')) {
        renderJournalList();
      }
    }
    schedules = data.schedules.filter(x => x && x.id !== '__journals__');
    idbSet('schedules', schedules);
    try { localStorage.setItem(SCHEDULES_STORAGE_KEY, JSON.stringify(schedules)); } catch {}
    if (!document.getElementById('modalCalendar').classList.contains('hidden')) {
      renderCalendar();
    }
  }
}

function getSupabaseHeaders(extra = {}) {
  const headers = { apikey: sbKey, ...extra };
  if (sbKey && !sbKey.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${sbKey}`;
  }
  return headers;
}

async function pushSharedState() {
  const nextVersion = Date.now();
  syncVersion = Math.max(syncVersion + 1, nextVersion);
  const packedSchedules = [...schedules, { id: '__journals__', items: journals }];
  const payload = { version: syncVersion, appTitle, members, schedules: packedSchedules };

  if (sbUrl && sbKey) {
    try {
      await fetch(`${sbUrl}/rest/v1/church_state?on_conflict=id`, {
        method: 'POST',
        headers: getSupabaseHeaders({
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        }),
        body: JSON.stringify({
          id: 'main',
          version: syncVersion,
          app_title: appTitle,
          members,
          schedules: packedSchedules,
          updated_at: new Date().toISOString()
        })
      });
    } catch (e) {
      console.warn('Supabase sync push failed:', e);
    }
  }

  try {
    const res = await fetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data?.version) syncVersion = Math.max(syncVersion, data.version);
  } catch (e) {
    // Local server may not be present when hosted statically
  }
}

async function pullSharedState(isInitial = false) {
  if (sbUrl && sbKey) {
    try {
      const res = await fetch(`${sbUrl}/rest/v1/church_state?id=eq.main&select=*`, {
        headers: getSupabaseHeaders()
      });
      const rows = await res.json();
      const row = Array.isArray(rows) ? rows[0] : null;
      if (!row || !row.version) {
        if (isInitial) pushSharedState();
      } else if (row.version > syncVersion) {
        applyIncomingState({
          version: row.version,
          appTitle: row.app_title,
          members: row.members,
          schedules: row.schedules
        });
      } else if (isInitial && syncVersion > row.version) {
        pushSharedState();
      }
    } catch (e) {
      console.warn('Supabase sync pull failed:', e);
    }
    return;
  }

  try {
    const res = await fetch('/api/state?t=' + Date.now());
    const data = await res.json();
    if (!data || !data.version) {
      if (isInitial) pushSharedState();
      return;
    }
    applyIncomingState(data);
  } catch (e) {
    // Offline or static file mode fallback
  }
}

function updateCloudUi() {
  const btn = document.getElementById('btnCloudSync');
  const banner = document.getElementById('cloudStatusBanner');
  if (sbUrl && sbKey) {
    btn.textContent = '🟢 실시간 동기화됨';
    btn.classList.add('btn-cloud-connected');
    if (banner) {
      banner.classList.add('connected');
      banner.innerHTML = `현재 상태: <b>Supabase 실시간 연결됨</b> (${escapeHtml(sbUrl)})`;
    }
  } else {
    btn.textContent = '☁️ 실시간 동기화';
    btn.classList.remove('btn-cloud-connected');
    if (banner) {
      banner.classList.remove('connected');
      banner.innerHTML = `현재 상태: <b>로컬 동기화</b> (Supabase 연결 시 모든 기기 실시간 공유)`;
    }
  }
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 2400);
}

// Lunar-to-Solar helper using Intl Chinese/Lunar calendar
function getSolarDateForLunarThisYear(birthDateStr) {
  if (!birthDateStr) return null;
  const [, mStr, dStr] = birthDateStr.split('-');
  const targetM = parseInt(mStr, 10);
  const targetD = parseInt(dStr, 10);
  if (!targetM || !targetD) return null;

  const year = new Date().getFullYear();
  const fmt = new Intl.DateTimeFormat('en-u-ca-chinese', {
    month: 'numeric',
    day: 'numeric'
  });

  // Scan current year (and early next year) to find matching lunar month & day
  const start = new Date(year, 0, 1);
  for (let i = 0; i < 400; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const parts = fmt.formatToParts(d);
    const lm = parseInt(parts.find(p => p.type === 'month')?.value || '0', 10);
    const ld = parseInt(parts.find(p => p.type === 'day')?.value || '0', 10);
    if (lm === targetM && ld === targetD) {
      return d;
    }
  }
  return null;
}

function getBirthdayInfo(member) {
  const raw = String(member.birthDate || '').trim();
  const yearMatch = raw.match(/^(\d{4})/);
  if (!yearMatch) return { label: '생년 미등록', isThisMonth: false, dDayText: '' };
  return { label: `${yearMatch[1]}년생`, isThisMonth: false, dDayText: '' };
}

const ROLE_ORDER = { '은장회': 1, '봉사회': 2, '어머니회': 3, '청년회': 4 };

function getRoleColorClass(role) {
  if (role === '은장회') return 'role-eunjang';
  if (role === '봉사회') return 'role-bongsa';
  if (role === '어머니회') return 'role-eomeoni';
  if (role === '청년회') return 'role-cheongnyeon';
  return '';
}

function getFilteredMembers() {
  return members
    .filter(m => {
      if (memberTypeFilter === 'existing' && m.isNewcomer) return false;
      if (memberTypeFilter === 'new' && !m.isNewcomer) return false;
      if (onlyNeedsVisit && !m.needsVisit) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = [
          m.name, m.role, m.job,
          m.isNewcomer ? '새영혼 새성도 새가족' : '성도 기존성도',
          ...(m.ministries || [])
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const oa = ROLE_ORDER[a.role] || 99;
      const ob = ROLE_ORDER[b.role] || 99;
      if (oa !== ob) return oa - ob;
      return (a.name || '').localeCompare(b.name || '', 'ko');
    });
}

function updateFilterCounts() {
  document.getElementById('countTypeAll').textContent = members.length;
  document.getElementById('countTypeExisting').textContent = members.filter(m => !m.isNewcomer).length;
  document.getElementById('countTypeNew').textContent = members.filter(m => m.isNewcomer).length;
  document.getElementById('countNeedsVisit').textContent = members.filter(m => m.needsVisit).length;
}

function renderMemberList() {
  updateFilterCounts();
  const list = getFilteredMembers();

  if (list.length === 0) {
    memberListEl.innerHTML = `<div class="empty-state"><p>조건에 맞는 성도가 없습니다.</p></div>`;
    return;
  }

  memberListEl.innerHTML = list.map(m => {
    const bInfo = getBirthdayInfo(m);
    const activeCls = m.id === selectedId ? 'active' : '';
    const avatarHtml = m.avatar
      ? `<img src="${m.avatar}" alt="${m.name}" />`
      : m.name.slice(0, 1);

    const badges = [];
    if (m.isNewcomer) badges.push(`<span class="mini-tag new">새영혼</span>`);
    else badges.push(`<span class="mini-tag existing">성도</span>`);
    if (m.needsVisit) badges.push(`<span class="mini-tag warn">심방필요</span>`);
    if (bInfo.isThisMonth) badges.push(`<span class="mini-tag">🎂 ${bInfo.dDayText || '이번달 생일'}</span>`);

    return `
      <div class="member-item ${activeCls}" data-id="${m.id}" role="listitem">
        <div class="item-avatar">${avatarHtml}</div>
        <div class="item-info">
          <div class="item-top">
            <span class="item-name">${escapeHtml(m.name)}</span>
            <span class="item-role ${getRoleColorClass(m.role)}">${escapeHtml(m.role)}</span>
          </div>
          <div class="item-sub">${escapeHtml(m.phone)}</div>
          ${badges.length ? `<div class="item-badges">${badges.join('')}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function renderDetail() {
  const m = members.find(x => x.id === selectedId);
  if (!m) {
    detailEmptyEl.classList.remove('hidden');
    detailContentEl.classList.add('hidden');
    return;
  }
  detailEmptyEl.classList.add('hidden');
  detailContentEl.classList.remove('hidden');

  // Header
  const avatarEl = document.getElementById('profileAvatar');
  avatarEl.innerHTML = m.avatar ? `<img src="${m.avatar}" alt="${m.name}" />` : m.name.slice(0, 1);

  document.getElementById('profileName').textContent = m.name;
  const roleEl = document.getElementById('profileRole');
  roleEl.textContent = m.role;
  roleEl.className = `role-badge ${getRoleColorClass(m.role)}`;
  document.getElementById('profileGender').textContent = m.gender;
  const typeBadge = document.getElementById('profileNewcomer');
  typeBadge.textContent = m.isNewcomer ? '새영혼' : '성도';
  typeBadge.classList.toggle('existing', !m.isNewcomer);
  typeBadge.classList.remove('hidden');

  const bInfo = getBirthdayInfo(m);
  document.getElementById('profileBirthdayBadge').textContent =
    `🎂 ${bInfo.label}${bInfo.dDayText ? ' · ' + bInfo.dDayText : ''}`;

  const cleanTel = (m.phone || '').replace(/[^0-9+]/g, '');
  document.getElementById('btnCall').href = cleanTel ? `tel:${cleanTel}` : '#';
  document.getElementById('btnSms').href = cleanTel ? `sms:${cleanTel}` : '#';
  document.getElementById('chkNeedsVisit').checked = Boolean(m.needsVisit);

  renderBasicTab(m);
  renderFamilyTab(m);
  renderFaithTab(m);
  renderVisitationTab(m);
  renderStatusTab(m);
}

function renderBasicTab(m) {
  const bInfo = getBirthdayInfo(m);
  const viewEl = document.getElementById('basicView');
  const formEl = document.getElementById('basicForm');
  viewEl.classList.remove('hidden');
  formEl.classList.add('hidden');
  document.getElementById('btnEditBasic').textContent = '수정';

  const mapUrl = m.address
    ? `https://map.naver.com/p/search/${encodeURIComponent(m.address)}`
    : '';

  viewEl.innerHTML = `
    <div class="info-box">
      <div class="info-label">이름 / 성별</div>
      <div class="info-value">${escapeHtml(m.name)} (${escapeHtml(m.gender || '-')})</div>
    </div>
    <div class="info-box">
      <div class="info-label">소속 / 구분</div>
      <div class="info-value">${escapeHtml(m.role || '-')} · ${m.isNewcomer ? '새영혼' : '성도'}</div>
    </div>
    <div class="info-box">
      <div class="info-label">생년 (출생연도)</div>
      <div class="info-value">${escapeHtml(bInfo.label)}</div>
    </div>
    <div class="info-box">
      <div class="info-label">구원 생년월일</div>
      <div class="info-value">${escapeHtml(m.salvationDate || '-')}</div>
    </div>
    <div class="info-box">
      <div class="info-label">연락처</div>
      <div class="info-value">${escapeHtml(m.phone || '-')}</div>
    </div>
    <div class="info-box">
      <div class="info-label">직업 / 직장 / 학교</div>
      <div class="info-value">${escapeHtml(m.job || '-')}</div>
    </div>
    <div class="info-box">
      <div class="info-label">소속 가정</div>
      <div class="info-value">${escapeHtml(m.householdName || `${m.name} 가정`)}</div>
    </div>
    <div class="info-box full">
      <div class="info-label">현주소</div>
      <div class="info-value">
        ${escapeHtml(m.address || '-')}
        ${mapUrl ? `<a class="map-link no-print" href="${mapUrl}" target="_blank" rel="noopener">지도 보기</a>` : ''}
      </div>
    </div>
  `;
}

function populateYearSelect(selectEl, selectedValue = '') {
  if (!selectEl) return;
  const initY = String(selectedValue || '').slice(0, 4);
  const currentYear = new Date().getFullYear();
  let opts = `<option value="">생년 선택</option>`;
  for (let y = currentYear; y >= 1925; y--) {
    opts += `<option value="${y}" ${String(y) === initY ? 'selected' : ''}>${y}년</option>`;
  }
  selectEl.innerHTML = opts;
}

function openBasicEdit(m) {
  const viewEl = document.getElementById('basicView');
  const formEl = document.getElementById('basicForm');
  viewEl.classList.add('hidden');
  formEl.classList.remove('hidden');
  document.getElementById('btnEditBasic').textContent = '취소';

  formEl.innerHTML = `
    <div class="form-row-2">
      <label>이름 *
        <input type="text" name="name" value="${escapeHtml(m.name || '')}" required />
      </label>
      <label>성별
        <select name="gender">
          <option value="여" ${m.gender === '여' ? 'selected' : ''}>여</option>
          <option value="남" ${m.gender === '남' ? 'selected' : ''}>남</option>
        </select>
      </label>
    </div>
    <div class="form-row-2">
      <label>소속
        <select name="role">
          ${['봉사회', '어머니회', '은장회', '청년회'].map(opt =>
            `<option value="${opt}" ${m.role === opt ? 'selected' : ''}>${opt}</option>`
          ).join('')}
        </select>
      </label>
      <label>구분
        <select name="isNewcomer">
          <option value="false" ${!m.isNewcomer ? 'selected' : ''}>성도</option>
          <option value="true" ${m.isNewcomer ? 'selected' : ''}>새영혼</option>
        </select>
      </label>
    </div>
    <div class="form-row-2">
      <label>생년 (출생연도)
        <select name="birthDate" id="editBirthYearSelect"></select>
      </label>
      <label>연락처 *
        <input type="tel" name="phone" value="${escapeHtml(m.phone || '')}" required />
      </label>
    </div>
    <label>구원 생년월일
      <div class="date-select-group" id="editSalvationDateGroup"></div>
      <input type="hidden" name="salvationDate" id="editSalvationDateHidden" value="${escapeHtml(m.salvationDate || '')}" />
    </label>
    <div class="form-row-2">
      <label>직업 / 직장 / 학교
        <input type="text" name="job" value="${escapeHtml(m.job || '')}" />
      </label>
      <label>소속 가정
        <input type="text" name="householdName" value="${escapeHtml(m.householdName || `${m.name} 가정`)}" />
      </label>
    </div>
    <label>현주소
      <input type="text" name="address" value="${escapeHtml(m.address || '')}" />
    </label>
    <div class="inline-actions">
      <button type="submit" class="btn btn-primary btn-sm">저장하기</button>
    </div>
  `;

  populateYearSelect(document.getElementById('editBirthYearSelect'), m.birthDate || '');
  mountDateSelects(
    document.getElementById('editSalvationDateGroup'),
    document.getElementById('editSalvationDateHidden'),
    m.salvationDate || ''
  );

  formEl.onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(formEl);
    m.name = fd.get('name').trim() || m.name;
    m.gender = fd.get('gender');
    m.role = fd.get('role') || '봉사회';
    m.isNewcomer = fd.get('isNewcomer') === 'true';
    m.registerType = m.isNewcomer ? '새영혼' : '성도';
    m.birthDate = fd.get('birthDate');
    m.phone = fd.get('phone');
    m.job = fd.get('job');
    m.householdName = (fd.get('householdName') || '').trim() || `${m.name} 가정`;
    m.address = fd.get('address');
    m.salvationDate = fd.get('salvationDate');
    saveMembers();
    renderMemberList();
    renderDetail();
    showToast('기본·연락처 정보가 저장되었습니다.');
  };
}

function renderFamilyTab(m) {
  const banner = document.getElementById('familyHeadBanner');
  const formEl = document.getElementById('familyHeadForm');
  banner.classList.remove('hidden');
  formEl.classList.add('hidden');
  banner.innerHTML = `
    <span>🏠 소속 가정: ${escapeHtml(m.householdName || m.name + ' 가정')} ${m.isHouseholdHead ? '(세대주)' : ''}</span>
    <button type="button" id="btnEditHousehold" class="btn btn-outline btn-xs no-print">수정</button>
  `;

  document.getElementById('btnEditHousehold').addEventListener('click', () => {
    banner.classList.add('hidden');
    formEl.classList.remove('hidden');
    formEl.innerHTML = `
      <div class="form-row-2">
        <label>소속 가정명
          <input type="text" name="householdName" value="${escapeHtml(m.householdName || m.name + ' 가정')}" required />
        </label>
        <label style="justify-content:flex-end;">
          <span style="display:flex;align-items:center;gap:6px;padding:9px 0;">
            <input type="checkbox" name="isHouseholdHead" ${m.isHouseholdHead ? 'checked' : ''} style="width:16px;height:16px;margin:0;" />
            세대주 여부
          </span>
        </label>
      </div>
      <div class="inline-actions">
        <button type="button" id="btnCancelHousehold" class="btn btn-ghost btn-xs">취소</button>
        <button type="submit" class="btn btn-primary btn-xs">저장</button>
      </div>
    `;
    document.getElementById('btnCancelHousehold').addEventListener('click', () => renderFamilyTab(m));
    formEl.onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(formEl);
      m.householdName = fd.get('householdName').trim() || `${m.name} 가정`;
      m.isHouseholdHead = fd.get('isHouseholdHead') === 'on';
      saveMembers();
      renderFamilyTab(m);
      showToast('소속 가정 정보가 저장되었습니다.');
    };
  });

  const listEl = document.getElementById('familyList');
  const fam = m.family || [];

  if (fam.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><p>등록된 가족 구성원이 없습니다.</p></div>`;
    return;
  }

  listEl.innerHTML = fam.map((f, idx) => {
    const linked = f.linkedId ? members.find(x => x.id === f.linkedId) : null;
    return `
      <div class="family-card">
        <button type="button" class="btn-inline-del no-print" data-del-family="${idx}" title="가족 연결 삭제">✕</button>
        <div class="family-rel">${escapeHtml(f.relation)}</div>
        <div class="family-name">${escapeHtml(linked ? linked.name : f.name)}</div>
        <div class="family-status">${escapeHtml(f.faithStatus)}</div>
      </div>
    `;
  }).join('');
}

function renderFaithTab(m) {
  const viewEl = document.getElementById('faithView');
  const formEl = document.getElementById('faithForm');
  viewEl.classList.remove('hidden');
  formEl.classList.add('hidden');
  document.getElementById('btnEditFaith').textContent = '수정';

  const makeTags = (arr, cls = '') =>
    arr && arr.length
      ? arr.map(t => `<span class="pill-tag ${cls}">${escapeHtml(t)}</span>`).join('')
      : `<span class="family-status">등록된 항목 없음</span>`;

  viewEl.innerHTML = `
    <div class="info-grid">
      <div class="info-box full">
        <div class="info-label">현재 봉사 부서</div>
        <div class="tag-list">${makeTags(m.ministries)}</div>
      </div>
    </div>
  `;
}

function openFaithEdit(m) {
  const viewEl = document.getElementById('faithView');
  const formEl = document.getElementById('faithForm');
  viewEl.classList.add('hidden');
  formEl.classList.remove('hidden');
  document.getElementById('btnEditFaith').textContent = '취소';

  formEl.innerHTML = `
    <label>현재 봉사 부서 (쉼표로 구분)
      <input type="text" name="ministries" value="${escapeHtml((m.ministries || []).join(', '))}" placeholder="시온찬양대, 안내위원" />
    </label>
    <div class="inline-actions">
      <button type="submit" class="btn btn-primary btn-sm">저장하기</button>
    </div>
  `;

  const splitTags = (val) => val.split(',').map(s => s.trim()).filter(Boolean);

  formEl.onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(formEl);
    m.ministries = splitTags(fd.get('ministries'));
    saveMembers();
    renderMemberList();
    renderDetail();
    showToast('봉사 부서 정보가 저장되었습니다.');
  };
}

function syncTypeSelect(selectEl, customEl, value) {
  if (!selectEl) return;
  const val = value || '가정심방';
  const hasOption = Array.from(selectEl.options).some(opt => opt.value === val && opt.value !== '__custom__');
  if (hasOption || !customEl) {
    selectEl.value = hasOption ? val : '가정심방';
    if (customEl) {
      customEl.value = '';
      customEl.classList.add('hidden');
    }
  } else {
    selectEl.value = '__custom__';
    customEl.value = val;
    customEl.classList.remove('hidden');
  }
}

function readTypeSelect(selectEl, customEl) {
  if (!selectEl) return '가정심방';
  if (selectEl.value === '__custom__' && customEl) {
    return customEl.value.trim() || '기타 심방';
  }
  return selectEl.value;
}

document.getElementById('visitType')?.addEventListener('change', () => {
  const sel = document.getElementById('visitType');
  const custom = document.getElementById('visitTypeCustom');
  if (!sel || !custom) return;
  if (sel.value === '__custom__') {
    custom.classList.remove('hidden');
    custom.focus();
  } else {
    custom.value = '';
    custom.classList.add('hidden');
  }
});

document.getElementById('calType')?.addEventListener('change', () => {
  const sel = document.getElementById('calType');
  const custom = document.getElementById('calTypeCustom');
  if (!sel || !custom) return;
  if (sel.value === '__custom__') {
    custom.classList.remove('hidden');
    custom.focus();
  } else {
    custom.value = '';
    custom.classList.add('hidden');
  }
});

let editingVisitId = null;
let pendingVisitPhoto = '';
let visitPhotoPromise = null;

function updateVisitPhotoPreview(dataUrl) {
  pendingVisitPhoto = dataUrl || '';
  const wrap = document.getElementById('visitPhotoPreviewWrap');
  const img = document.getElementById('visitPhotoPreviewImg');
  if (pendingVisitPhoto) {
    img.src = pendingVisitPhoto;
    wrap.classList.remove('hidden');
  } else {
    img.src = '';
    wrap.classList.add('hidden');
  }
}

function renderVisitationTab(m) {
  editingVisitId = null;
  updateVisitPhotoPreview('');
  document.getElementById('visitPhotoInput').value = '';
  document.getElementById('pinnedPrayerText').textContent = m.pinnedPrayer || '등록된 고정 기도제목이 없습니다.';
  document.getElementById('pinnedPrayerText').classList.remove('hidden');
  document.getElementById('pinnedPrayerEdit').classList.add('hidden');
  document.getElementById('visitForm').classList.add('hidden');

  const timelineEl = document.getElementById('visitTimeline');
  const visits = [...(m.visitations || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  if (visits.length === 0) {
    timelineEl.innerHTML = `<div class="empty-state"><p>아직 심방 기록이 없습니다. 첫 기록을 남겨보세요.</p></div>`;
    return;
  }

  timelineEl.innerHTML = visits.map(v => `
    <div class="timeline-item">
      <div class="timeline-top">
        <div>
          <span class="visit-type-badge">${escapeHtml(v.type)}</span>
          <span class="timeline-meta">${escapeHtml(v.date)}</span>
          ${v.location ? `<span class="timeline-meta">📍 ${escapeHtml(v.location)}</span>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="timeline-meta">기록: ${escapeHtml(v.author)}</span>
          <button type="button" class="btn-inline-edit no-print" data-edit-visit="${v.id}" title="심방 기록 수정">수정</button>
          <button type="button" class="btn-inline-del no-print" data-del-visit="${v.id}" title="심방 기록 삭제">삭제</button>
        </div>
      </div>
      <p class="timeline-note">${escapeHtml(v.note)}</p>
      ${v.photo ? `
        <div class="timeline-photo-wrap">
          <img src="${v.photo}" alt="심방 사진" class="timeline-photo" data-zoom-photo="${v.photo}" />
        </div>
      ` : ''}
      ${v.prayer ? `
        <div class="timeline-prayer ${v.answered ? 'answered' : ''}">
          <span>🙏 ${escapeHtml(v.prayer)}</span>
          <label class="answered-check no-print">
            <input type="checkbox" data-toggle-answer="${v.id}" ${v.answered ? 'checked' : ''} />
            <span>응답됨</span>
          </label>
        </div>
      ` : ''}
    </div>
  `).join('');
}

let editingStatusId = null;

function renderStatusTab(m) {
  editingStatusId = null;
  document.getElementById('statusForm').classList.add('hidden');
  const listEl = document.getElementById('statusList');
  const memos = [...(m.statusMemos || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  if (memos.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><p>등록된 근황 메모가 없습니다. '+ 근황 추가'를 눌러 기록해 보세요.</p></div>`;
    return;
  }

  listEl.innerHTML = memos.map(st => `
    <div class="timeline-item">
      <div class="timeline-top">
        <span class="timeline-meta">${escapeHtml(st.date || '')}</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="timeline-meta">작성: ${escapeHtml(st.author || '담당자')}</span>
          <button type="button" class="btn-inline-edit no-print" data-edit-status="${st.id}">수정</button>
          <button type="button" class="btn-inline-del no-print" data-del-status="${st.id}">삭제</button>
        </div>
      </div>
      <p class="timeline-note" style="white-space:pre-wrap;margin-bottom:0;">${escapeHtml(st.memo)}</p>
    </div>
  `).join('');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Easy Year / Month / Day Date Selectors (for birthDate & salvationDate)
function mountDateSelects(container, hiddenInput, initialValue = '') {
  if (!container) return;
  const [initY = '', initM = '', initD = ''] = (initialValue || '').split('-');
  const currentYear = new Date().getFullYear();

  let yOpts = `<option value="">연도</option>`;
  for (let y = currentYear; y >= 1925; y--) {
    yOpts += `<option value="${y}" ${String(y) === initY ? 'selected' : ''}>${y}년</option>`;
  }

  let mOpts = `<option value="">월</option>`;
  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, '0');
    mOpts += `<option value="${mm}" ${mm === initM ? 'selected' : ''}>${m}월</option>`;
  }

  let dOpts = `<option value="">일</option>`;
  for (let d = 1; d <= 31; d++) {
    const dd = String(d).padStart(2, '0');
    dOpts += `<option value="${dd}" ${dd === initD ? 'selected' : ''}>${d}일</option>`;
  }

  container.innerHTML = `
    <select data-part="y" aria-label="연도">${yOpts}</select>
    <select data-part="m" aria-label="월">${mOpts}</select>
    <select data-part="d" aria-label="일">${dOpts}</select>
  `;

  const syncHidden = () => {
    const y = container.querySelector('[data-part="y"]').value;
    const m = container.querySelector('[data-part="m"]').value;
    const d = container.querySelector('[data-part="d"]').value;
    if (hiddenInput) {
      hiddenInput.value = (y && m && d) ? `${y}-${m}-${d}` : '';
    }
  };

  container.querySelectorAll('select').forEach(sel => sel.addEventListener('change', syncHidden));
  syncHidden();
}

// Event Listeners
searchInputEl.addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderMemberList();
});

chkFilterNeedsVisitEl.addEventListener('change', (e) => {
  onlyNeedsVisit = e.target.checked;
  renderMemberList();
});

memberTypeFilterEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.type-pill');
  if (!btn) return;
  memberTypeFilter = btn.dataset.type;
  memberTypeFilterEl.querySelectorAll('.type-pill').forEach(b => b.classList.toggle('active', b === btn));
  renderMemberList();
});

memberListEl.addEventListener('click', (e) => {
  const item = e.target.closest('.member-item');
  if (!item) return;
  selectedId = item.dataset.id;
  workspaceEl.classList.add('mobile-detail');
  renderMemberList();
  renderDetail();
});

document.getElementById('btnMobileBack').addEventListener('click', () => {
  workspaceEl.classList.remove('mobile-detail');
});

// Tabs
document.querySelector('.card-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  activeTab = btn.dataset.tab;
  document.querySelectorAll('.tab-btn').forEach(b => {
    const active = b === btn;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('active', p.id === `tab-${activeTab}`);
  });
});

// Copy Address
document.getElementById('btnCopyAddr').addEventListener('click', async () => {
  const m = members.find(x => x.id === selectedId);
  if (!m?.address) return showToast('등록된 주소가 없습니다.');
  try {
    await navigator.clipboard.writeText(m.address);
    showToast('주소가 클립보드에 복사되었습니다.');
  } catch {
    showToast(m.address);
  }
});

// Print / Export 1-Page Member PDF
function buildMemberPdfBody(m) {
  const bInfo = getBirthdayInfo(m);
  const famText = (m.family || []).map(f => `${f.name}(${f.relation} · ${f.faithStatus})`).join(' / ') || '-';
  const minText = (m.ministries || []).join(', ') || '-';
  const visits = [...(m.visitations || [])].sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 3);
  const visitRows = visits.length
    ? visits.map(v => `
      <tr>
        <th>${escapeHtml(v.date)}<br/>(${escapeHtml(v.type)})</th>
        <td colspan="3"><b>기록: ${escapeHtml(v.author)}</b> — ${escapeHtml(v.note)}${v.prayer ? `<br/><i>🙏 ${escapeHtml(v.prayer)}${v.answered ? ' (응답됨 ✓)' : ''}</i>` : ''}</td>
      </tr>`).join('')
    : `<tr><th>심방 기록</th><td colspan="3">등록된 심방 기록이 없습니다.</td></tr>`;

  return `
  <div class="hdr">
    <h1>${escapeHtml(appTitle)}</h1>
    <span class="badge">${m.isNewcomer ? '새영혼' : '성도'} · ${escapeHtml(m.role)}</span>
  </div>
  <div class="top">
    <div class="photo">${m.avatar ? `<img src="${m.avatar}" />` : '사진'}</div>
    <table>
      <tr><th>성 명</th><td><b>${escapeHtml(m.name)}</b> (${escapeHtml(m.gender)})</td><th>소 속</th><td>${escapeHtml(m.role)}</td></tr>
      <tr><th>생 년</th><td>${escapeHtml(bInfo.label)}</td><th>구원 생년월일</th><td>${escapeHtml(m.salvationDate || '-')}</td></tr>
      <tr><th>연 락 처</th><td>${escapeHtml(m.phone || '-')}</td><th>직업/학교</th><td>${escapeHtml(m.job || '-')}</td></tr>
      <tr><th>현 주 소</th><td colspan="3">${escapeHtml(m.address || '-')}</td></tr>
    </table>
  </div>
  <h2>가족 관계 (${escapeHtml(m.householdName || m.name + ' 가정')})</h2>
  <table><tr><th>구성원</th><td colspan="3">${escapeHtml(famText)}</td></tr></table>
  <h2>봉사 부서</h2>
  <table><tr><th>현재 봉사</th><td colspan="3">${escapeHtml(minText)}</td></tr></table>
  <h2>고정 기도제목 및 최근 심방 기록</h2>
  <table>
    <tr><th>고정 기도제목</th><td colspan="3">${escapeHtml(m.pinnedPrayer || '-')}</td></tr>
    ${visitRows}
  </table>
  <div class="foot">${escapeHtml(appTitle)} · 출력일: ${new Date().toISOString().slice(0, 10)}</div>`;
}

function buildMemberPdfHtml(m) {
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"/>
<style>
  @page { size: A4; margin: 13mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Malgun Gothic', sans-serif; color: #1c2434; font-size: 9.2pt; line-height: 1.45; }
  .hdr { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2.5px solid #274472; padding-bottom: 8px; margin-bottom: 12px; }
  .hdr h1 { margin: 0; font-size: 16pt; color: #274472; }
  .badge { background: #eef3fb; color: #274472; padding: 3px 9px; border-radius: 5px; font-size: 8.5pt; font-weight: 700; }
  .top { display: flex; gap: 12px; margin-bottom: 10px; }
  .photo { width: 72px; height: 90px; border: 1px dashed #94a3b8; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-size: 8pt; color: #647487; overflow: hidden; flex-shrink: 0; }
  .photo img { width: 100%; height: 100%; object-fit: cover; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 8.8pt; }
  th, td { border: 1px solid #d5dce6; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #eef3fb; color: #274472; width: 18%; font-weight: 700; }
  h2 { font-size: 10.2pt; color: #274472; margin: 10px 0 5px; border-left: 3.5px solid #274472; padding-left: 7px; }
  .foot { text-align: right; font-size: 7.8pt; color: #647087; margin-top: 8px; }
</style></head><body>${buildMemberPdfBody(m)}</body></html>`;
}

async function handlePrint() {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  showToast(`${m.name} 성도님 PDF 생성 중...`);
  try {
    const res = await fetch('/api/export-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: `${m.name}_신상카드.pdf`,
        html: buildMemberPdfHtml(m)
      })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'PDF 생성 실패');

    const a = document.createElement('a');
    a.href = data.url;
    a.download = data.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`PDF 저장 완료: ${data.filename} (exports 폴더)`);
  } catch (err) {
    console.error(err);
    showToast('PDF 생성 중 오류가 발생했습니다. 브라우저 인쇄를 시도합니다.');
    window.print();
  }
}
document.getElementById('btnPrint').addEventListener('click', handlePrint);
document.getElementById('btnPrintMobile').addEventListener('click', openPdfPreviewModal);

// Avatar Upload (with automatic canvas compression for mobile photos)
function compressAvatarImage(file, maxSize = 240) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

document.getElementById('avatarInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  const m = members.find(x => x.id === selectedId);
  if (!file || !m) return;
  try {
    m.avatar = await compressAvatarImage(file, 320);
    saveMembers();
    renderMemberList();
    renderDetail();
    showToast('프로필 사진이 업데이트되었습니다.');
  } catch (err) {
    console.error('Avatar upload error:', err);
    showToast('사진을 불러오는 중 오류가 발생했습니다.');
  } finally {
    e.target.value = '';
  }
});

// Edit Basic / Faith toggles
document.getElementById('btnEditBasic').addEventListener('click', () => {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  const isEditing = !document.getElementById('basicForm').classList.contains('hidden');
  if (isEditing) renderBasicTab(m);
  else openBasicEdit(m);
});

document.getElementById('btnEditFaith').addEventListener('click', () => {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  const isEditing = !document.getElementById('faithForm').classList.contains('hidden');
  if (isEditing) renderFaithTab(m);
  else openFaithEdit(m);
});

// App Title Edit
function renderAppTitle() {
  document.getElementById('appTitleText').textContent = appTitle;
  document.title = appTitle;
}

document.getElementById('btnEditAppTitle').addEventListener('click', () => {
  document.getElementById('appTitleInput').value = appTitle;
  document.getElementById('brandTitleView').classList.add('hidden');
  document.getElementById('brandTitleForm').classList.remove('hidden');
  document.getElementById('appTitleInput').focus();
});

document.getElementById('btnCancelAppTitle').addEventListener('click', () => {
  document.getElementById('brandTitleForm').classList.add('hidden');
  document.getElementById('brandTitleView').classList.remove('hidden');
});

document.getElementById('brandTitleForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const nextTitle = document.getElementById('appTitleInput').value.trim();
  if (!nextTitle) return;
  appTitle = nextTitle;
  localStorage.setItem(TITLE_STORAGE_KEY, appTitle);
  renderAppTitle();
  pushSharedState();
  document.getElementById('brandTitleForm').classList.add('hidden');
  document.getElementById('brandTitleView').classList.remove('hidden');
  showToast('제목이 변경되었습니다.');
});
document.getElementById('chkNeedsVisit').addEventListener('change', (e) => {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  m.needsVisit = e.target.checked;
  saveMembers();
  renderMemberList();
  showToast(m.needsVisit ? `${m.name} 성도님이 '심방 필요'로 표시되었습니다.` : `'심방 필요' 표시가 해제되었습니다.`);
});

// Delete Member (Modal Confirm)
document.getElementById('btnDeleteMember').addEventListener('click', () => {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  document.getElementById('deleteConfirmMsg').textContent =
    `'${m.name} (${m.role})' 성도님의 신상카드를 삭제하시겠습니까? 삭제 후에는 복구할 수 없습니다.`;
  document.getElementById('modalConfirmDelete').classList.remove('hidden');
});

document.getElementById('btnConfirmDeleteMember').addEventListener('click', () => {
  const idx = members.findIndex(x => x.id === selectedId);
  if (idx === -1) return;
  const removed = members.splice(idx, 1)[0];
  members.forEach(other => {
    if (other.family) {
      other.family = other.family.filter(f => f.linkedId !== removed.id);
    }
  });
  selectedId = members[0]?.id || null;
  saveMembers();
  document.getElementById('modalConfirmDelete').classList.add('hidden');
  workspaceEl.classList.remove('mobile-detail');
  renderMemberList();
  renderDetail();
  showToast(`${removed.name} 성도님 카드가 삭제되었습니다.`);
});

// Family Delete
document.getElementById('familyList').addEventListener('click', (e) => {
  const delBtn = e.target.closest('button[data-del-family]');
  if (!delBtn) return;
  const m = members.find(x => x.id === selectedId);
  const idx = parseInt(delBtn.dataset.delFamily, 10);
  if (!m || Number.isNaN(idx)) return;
  m.family.splice(idx, 1);
  saveMembers();
  renderFamilyTab(m);
  showToast('가족 구성원이 삭제되었습니다.');
});

// Pinned Prayer Edit
document.getElementById('btnEditPinnedPrayer').addEventListener('click', () => {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  document.getElementById('pinnedPrayerInput').value = m.pinnedPrayer || '';
  document.getElementById('pinnedPrayerText').classList.add('hidden');
  document.getElementById('pinnedPrayerEdit').classList.remove('hidden');
});
document.getElementById('btnCancelPinned').addEventListener('click', () => {
  const m = members.find(x => x.id === selectedId);
  if (m) renderVisitationTab(m);
});
document.getElementById('btnSavePinned').addEventListener('click', () => {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  m.pinnedPrayer = document.getElementById('pinnedPrayerInput').value.trim();
  saveMembers();
  renderVisitationTab(m);
  showToast('고정 기도제목이 저장되었습니다.');
});

// Visitation Form
document.getElementById('visitPhotoInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  visitPhotoPromise = (async () => {
    try {
      const compressed = await compressAvatarImage(file, 480);
      updateVisitPhotoPreview(compressed);
    } catch (err) {
      console.error('Visit photo error:', err);
      showToast('사진을 불러오지 못했습니다.');
    } finally {
      visitPhotoPromise = null;
    }
  })();
  await visitPhotoPromise;
});

document.getElementById('btnRemoveVisitPhoto').addEventListener('click', () => {
  visitPhotoPromise = null;
  document.getElementById('visitPhotoInput').value = '';
  updateVisitPhotoPreview('');
});

document.getElementById('btnToggleVisitForm').addEventListener('click', () => {
  editingVisitId = null;
  visitPhotoPromise = null;
  const form = document.getElementById('visitForm');
  document.getElementById('visitDate').value = new Date().toISOString().slice(0, 10);
  syncTypeSelect(document.getElementById('visitType'), document.getElementById('visitTypeCustom'), '가정심방');
  document.getElementById('visitAuthor').value = '이목자 순장';
  document.getElementById('visitLocation').value = '';
  document.getElementById('visitNote').value = '';
  document.getElementById('visitPrayer').value = '';
  document.getElementById('visitPhotoInput').value = '';
  updateVisitPhotoPreview('');
  form.classList.toggle('hidden');
});
document.getElementById('btnCancelVisit').addEventListener('click', () => {
  editingVisitId = null;
  visitPhotoPromise = null;
  document.getElementById('visitPhotoInput').value = '';
  updateVisitPhotoPreview('');
  document.getElementById('visitForm').classList.add('hidden');
});
document.getElementById('visitForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (visitPhotoPromise) await visitPhotoPromise;
  const m = members.find(x => x.id === selectedId);
  if (!m) return;

  m.visitations = m.visitations || [];
  const dateVal = document.getElementById('visitDate').value;
  const typeVal = readTypeSelect(document.getElementById('visitType'), document.getElementById('visitTypeCustom'));
  const authorVal = document.getElementById('visitAuthor').value.trim() || '이목자 순장';
  const locationVal = document.getElementById('visitLocation').value.trim();
  const noteVal = document.getElementById('visitNote').value.trim();
  const prayerVal = document.getElementById('visitPrayer').value.trim();
  const photoVal = pendingVisitPhoto || '';

  if (editingVisitId) {
    const existing = m.visitations.find(v => v.id === editingVisitId);
    if (existing) {
      existing.date = dateVal;
      existing.type = typeVal;
      existing.author = authorVal;
      existing.location = locationVal;
      existing.note = noteVal;
      existing.prayer = prayerVal;
      existing.photo = photoVal;
    }
    editingVisitId = null;
    showToast('심방 기록이 수정되었습니다.');
  } else {
    m.visitations.unshift({
      id: 'v_' + Date.now(),
      date: dateVal,
      type: typeVal,
      author: authorVal,
      location: locationVal,
      note: noteVal,
      prayer: prayerVal,
      photo: photoVal,
      answered: false
    });
    m.needsVisit = false;
    showToast('심방 기록이 추가되었습니다.');
  }

  saveMembers();
  e.target.reset();
  document.getElementById('visitAuthor').value = '이목자 순장';
  syncTypeSelect(document.getElementById('visitType'), document.getElementById('visitTypeCustom'), '가정심방');
  updateVisitPhotoPreview('');
  renderMemberList();
  renderVisitationTab(m);
});

// Toggle Prayer Answered, Photo Zoom, Edit & Delete Visit
document.getElementById('visitTimeline').addEventListener('click', (e) => {
  const zoomImg = e.target.closest('img[data-zoom-photo]');
  if (zoomImg) {
    document.getElementById('photoZoomImg').src = zoomImg.dataset.zoomPhoto;
    document.getElementById('modalPhotoZoom').classList.remove('hidden');
    return;
  }

  const m = members.find(x => x.id === selectedId);
  if (!m) return;

  const editBtn = e.target.closest('button[data-edit-visit]');
  if (editBtn) {
    const v = (m.visitations || []).find(x => x.id === editBtn.dataset.editVisit);
    if (!v) return;
    editingVisitId = v.id;
    document.getElementById('visitDate').value = v.date || '';
    syncTypeSelect(document.getElementById('visitType'), document.getElementById('visitTypeCustom'), v.type || '가정심방');
    document.getElementById('visitAuthor').value = v.author || '이목자 순장';
    document.getElementById('visitLocation').value = v.location || '';
    document.getElementById('visitNote').value = v.note || '';
    document.getElementById('visitPrayer').value = v.prayer || '';
    document.getElementById('visitPhotoInput').value = '';
    updateVisitPhotoPreview(v.photo || '');
    const form = document.getElementById('visitForm');
    form.classList.remove('hidden');
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }

  const delBtn = e.target.closest('button[data-del-visit]');
  if (!delBtn) return;
  m.visitations = (m.visitations || []).filter(v => v.id !== delBtn.dataset.delVisit);
  saveMembers();
  renderVisitationTab(m);
  showToast('심방 기록이 삭제되었습니다.');
});

document.getElementById('visitTimeline').addEventListener('change', (e) => {
  const cb = e.target.closest('input[data-toggle-answer]');
  if (!cb) return;
  const m = members.find(x => x.id === selectedId);
  const v = m?.visitations?.find(x => x.id === cb.dataset.toggleAnswer);
  if (!v) return;
  v.answered = cb.checked;
  saveMembers();
  renderVisitationTab(m);
  showToast(v.answered ? '기도 응답으로 체크되었습니다! 🙏' : '응답 체크가 해제되었습니다.');
});

// Status Memos (⑤ 성도 근황)
document.getElementById('btnToggleStatusForm').addEventListener('click', () => {
  editingStatusId = null;
  document.getElementById('statusDate').value = new Date().toISOString().slice(0, 10);
  document.getElementById('statusMemoInput').value = '';
  document.getElementById('statusForm').classList.toggle('hidden');
});

document.getElementById('btnCancelStatus').addEventListener('click', () => {
  editingStatusId = null;
  document.getElementById('statusForm').classList.add('hidden');
});

document.getElementById('statusForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  m.statusMemos = m.statusMemos || [];

  const dateVal = document.getElementById('statusDate').value;
  const authorVal = document.getElementById('statusAuthor').value.trim() || '담당자';
  const memoVal = document.getElementById('statusMemoInput').value.trim();
  if (!memoVal) return;

  if (editingStatusId) {
    const existing = m.statusMemos.find(s => s.id === editingStatusId);
    if (existing) {
      existing.date = dateVal;
      existing.author = authorVal;
      existing.memo = memoVal;
    }
    editingStatusId = null;
    showToast('성도 근황 메모가 수정되었습니다.');
  } else {
    m.statusMemos.unshift({
      id: 'st_' + Date.now(),
      date: dateVal,
      author: authorVal,
      memo: memoVal
    });
    showToast('성도 근황 메모가 저장되었습니다.');
  }

  saveMembers();
  e.target.reset();
  document.getElementById('statusAuthor').value = '담당자';
  renderStatusTab(m);
});

document.getElementById('statusList').addEventListener('click', (e) => {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;

  const editBtn = e.target.closest('button[data-edit-status]');
  if (editBtn) {
    const st = (m.statusMemos || []).find(s => s.id === editBtn.dataset.editStatus);
    if (!st) return;
    editingStatusId = st.id;
    document.getElementById('statusDate').value = st.date || '';
    document.getElementById('statusAuthor').value = st.author || '담당자';
    document.getElementById('statusMemoInput').value = st.memo || '';
    document.getElementById('statusForm').classList.remove('hidden');
    return;
  }

  const delBtn = e.target.closest('button[data-del-status]');
  if (delBtn) {
    m.statusMemos = (m.statusMemos || []).filter(s => s.id !== delBtn.dataset.delStatus);
    saveMembers();
    renderStatusTab(m);
    showToast('근황 메모가 삭제되었습니다.');
  }
});

// PDF Preview Modal
function openPdfPreviewModal() {
  pdfPreviewMode = 'member';
  const m = members.find(x => x.id === selectedId) || members[0];
  const paper = document.getElementById('pdfPreviewPaper');
  if (!m) {
    paper.innerHTML = '<div class="empty-state"><p>표시할 성도 정보가 없습니다.</p></div>';
  } else {
    paper.innerHTML = buildMemberPdfBody(m);
  }
  document.getElementById('modalPdfPreview').classList.remove('hidden');
}

document.getElementById('btnOpenSummaryPreview').addEventListener('click', openPdfPreviewModal);

// Photo Zoom in PDF Preview
document.getElementById('pdfPreviewPaper').addEventListener('click', (e) => {
  const img = e.target.closest('.photo img');
  if (!img || !img.src) return;
  document.getElementById('photoZoomImg').src = img.src;
  document.getElementById('modalPhotoZoom').classList.remove('hidden');
});

document.getElementById('modalPhotoZoom').addEventListener('click', (e) => {
  if (e.target.id === 'modalPhotoZoom') {
    document.getElementById('modalPhotoZoom').classList.add('hidden');
  }
});

document.getElementById('btnDownloadSummaryPdf').addEventListener('click', async () => {
  let filename = '';
  let html = '';

  if (pdfPreviewMode === 'journal') {
    const j = journals.find(x => x.id === selectedJournalId);
    if (!j) return;
    filename = `${appTitle}_${j.title}_교제장.pdf`;
    html = buildJournalPdfHtml(j);
  } else {
    const m = members.find(x => x.id === selectedId) || members[0];
    if (!m) return;
    filename = `${appTitle}_${m.name}_신상카드.pdf`;
    html = buildMemberPdfHtml(m);
  }

  showToast(`${filename} 생성 중...`);
  try {
    const res = await fetch('/api/export-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, html })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'PDF 생성 실패');

    const a = document.createElement('a');
    a.href = data.url;
    a.download = data.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`PDF 저장 완료: ${data.filename}`);
  } catch (err) {
    console.warn('Server PDF export unavailable, falling back to browser print:', err);
    document.getElementById('modalPdfPreview').classList.add('hidden');
    showToast('브라우저 인쇄 창에서 "PDF로 저장"을 선택해 주세요.');
    window.print();
  }
});

// Modals
document.querySelectorAll('[data-close-modal]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.closeModal).classList.add('hidden');
  });
});

let pendingAddAvatar = '';

function resetAddAvatarPreview() {
  pendingAddAvatar = '';
  document.getElementById('addAvatarPreview').innerHTML = '사진';
  document.getElementById('addAvatarInput').value = '';
  document.getElementById('btnClearAddAvatar').classList.add('hidden');
}

document.getElementById('addAvatarInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    pendingAddAvatar = await compressAvatarImage(file, 320);
    document.getElementById('addAvatarPreview').innerHTML = `<img src="${pendingAddAvatar}" alt="미리보기" />`;
    document.getElementById('btnClearAddAvatar').classList.remove('hidden');
  } catch (err) {
    console.error('Add member avatar error:', err);
    showToast('사진을 불러오는 중 오류가 발생했습니다.');
  }
});

document.getElementById('btnClearAddAvatar').addEventListener('click', resetAddAvatarPreview);

function openAddMemberModal() {
  resetAddAvatarPreview();
  populateYearSelect(document.getElementById('addBirthYearSelect'), '');
  mountDateSelects(
    document.querySelector('[data-date-group="addSalvationDate"]'),
    document.getElementById('addSalvationDateHidden'),
    ''
  );
  document.getElementById('modalAddMember').classList.remove('hidden');
}

document.getElementById('btnAddMember').addEventListener('click', openAddMemberModal);
document.getElementById('btnAddMemberMobile').addEventListener('click', openAddMemberModal);

// Mobile Topbar Menu Toggle
const topbarActionsEl = document.getElementById('topbarActions');
const btnMobileMenuToggle = document.getElementById('btnMobileMenuToggle');
btnMobileMenuToggle.addEventListener('click', () => {
  const isOpen = topbarActionsEl.classList.toggle('mobile-open');
  btnMobileMenuToggle.setAttribute('aria-expanded', String(isOpen));
  btnMobileMenuToggle.textContent = isOpen ? '✕ 닫기' : '☰ 메뉴';
});

topbarActionsEl.addEventListener('click', (e) => {
  if (e.target.closest('button') && topbarActionsEl.classList.contains('mobile-open')) {
    topbarActionsEl.classList.remove('mobile-open');
    btnMobileMenuToggle.setAttribute('aria-expanded', 'false');
    btnMobileMenuToggle.textContent = '☰ 메뉴';
  }
});

document.getElementById('formAddMember').addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const isNew = fd.get('isNewcomer') === 'true';
  const newMember = {
    id: 'm_' + Date.now(),
    name: fd.get('name').trim(),
    role: fd.get('role'),
    gender: fd.get('gender'),
    avatar: pendingAddAvatar || '',
    isNewcomer: isNew,
    myGroup: true,
    group: '',
    org: '',
    birthDate: fd.get('birthDate') || '',
    birthType: '',
    phone: fd.get('phone').trim(),
    address: fd.get('address').trim(),
    salvationDate: fd.get('salvationDate') || '',
    job: (fd.get('job') || '').trim(),
    anniversary: '',
    emergencyContact: '',
    isHouseholdHead: true,
    householdName: (fd.get('householdName') || '').trim() || `${fd.get('name').trim()} 가정`,
    family: [],
    registeredDate: new Date().toISOString().slice(0, 10),
    registerType: isNew ? '새영혼' : '성도',
    baptismType: '미세례',
    baptismDate: '',
    baptismChurch: '',
    trainings: isNew ? ['새가족반 등록'] : [],
    ministries: [],
    gifts: [],
    needsVisit: isNew,
    pinnedPrayer: fd.get('pinnedPrayer').trim(),
    visitations: []
  };

  members.unshift(newMember);
  selectedId = newMember.id;
  saveMembers();
  e.target.reset();
  resetAddAvatarPreview();
  document.getElementById('modalAddMember').classList.add('hidden');
  workspaceEl.classList.add('mobile-detail');
  renderMemberList();
  renderDetail();
  showToast(`${newMember.name} 성도님이 등록되었습니다.`);
});

// Add Family Modal
const familySelectEl = document.getElementById('familyMemberSelect');
document.getElementById('btnAddFamily').addEventListener('click', () => {
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  familySelectEl.innerHTML = `<option value="">-- 직접 입력 (비신자 / 타교회 / 미등록) --</option>` +
    members.filter(x => x.id !== m.id).map(x =>
      `<option value="${x.id}">${escapeHtml(x.name)} (${escapeHtml(x.role)} · ${escapeHtml(x.group)})</option>`
    ).join('');
  document.getElementById('familyManualFields').classList.remove('hidden');
  document.getElementById('modalAddFamily').classList.remove('hidden');
});

familySelectEl.addEventListener('change', () => {
  document.getElementById('familyManualFields').classList.toggle('hidden', Boolean(familySelectEl.value));
});

document.getElementById('formAddFamily').addEventListener('submit', (e) => {
  e.preventDefault();
  const m = members.find(x => x.id === selectedId);
  if (!m) return;
  const fd = new FormData(e.target);
  const linkedId = fd.get('linkedId');
  const relation = fd.get('relation');

  m.family = m.family || [];
  if (linkedId) {
    const target = members.find(x => x.id === linkedId);
    if (!target) return;
    m.family.push({
      relation,
      linkedId: target.id,
      name: target.name,
      faithStatus: `본교회 출석 (${target.role})`
    });
  } else {
    const name = fd.get('name').trim();
    if (!name) return showToast('가족 성함을 입력해 주세요.');
    m.family.push({
      relation,
      linkedId: '',
      name,
      faithStatus: fd.get('faithStatus')
    });
  }

  saveMembers();
  e.target.reset();
  document.getElementById('modalAddFamily').classList.add('hidden');
  renderFamilyTab(m);
  showToast('가족 구성원이 추가되었습니다.');
});

// Cloud Sync Modal (Supabase)
document.getElementById('btnCloudSync').addEventListener('click', async () => {
  if (sbUrl && sbKey) {
    await pullSharedState(true);
    showToast('실시간 동기화 완료! (Supabase 연결됨)');
    return;
  }
  document.getElementById('sbUrlInput').value = sbUrl;
  document.getElementById('sbKeyInput').value = sbKey;
  updateCloudUi();
  document.getElementById('modalCloudSync').classList.remove('hidden');
});

document.getElementById('formCloudSync').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nextUrl = document.getElementById('sbUrlInput').value.trim().replace(/\/+$/, '');
  const nextKey = document.getElementById('sbKeyInput').value.trim();
  if (!nextUrl || !nextKey) return showToast('Supabase Project URL과 Anon Key를 모두 입력해 주세요.');
  sbUrl = nextUrl;
  sbKey = nextKey;
  localStorage.setItem(CLOUD_SB_URL_KEY, sbUrl);
  localStorage.setItem(CLOUD_SB_KEY_KEY, sbKey);
  updateCloudUi();
  await pullSharedState(true);
  document.getElementById('modalCloudSync').classList.add('hidden');
  showToast('Supabase 실시간 동기화가 연결되었습니다!');
});

document.getElementById('btnDisconnectCloud').addEventListener('click', () => {
  sbUrl = '';
  sbKey = '';
  localStorage.removeItem(CLOUD_SB_URL_KEY);
  localStorage.removeItem(CLOUD_SB_KEY_KEY);
  document.getElementById('sbUrlInput').value = '';
  document.getElementById('sbKeyInput').value = '';
  updateCloudUi();
  showToast('로컬 동기화 모드로 전환되었습니다.');
});

document.getElementById('btnCopyShareLink').addEventListener('click', async () => {
  const u = document.getElementById('sbUrlInput').value.trim().replace(/\/+$/, '') || sbUrl;
  const k = document.getElementById('sbKeyInput').value.trim() || sbKey;
  if (!u || !k) return showToast('먼저 Supabase URL과 Anon Key를 입력해 주세요.');
  const shareUrl = `${window.location.origin}${window.location.pathname}?sb_url=${encodeURIComponent(u)}&sb_key=${encodeURIComponent(k)}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast('공유 링크가 복사되었습니다! 다른 기기에서 열면 자동 연결됩니다.');
  } catch {
    showToast(shareUrl);
  }
});

// Visitation Calendar Modal
function getEventsForDate(dateStr) {
  return schedules
    .filter(s => s.date === dateStr)
    .map(s => ({ ...s, kind: 'planned' }));
}

function renderCalendar() {
  document.getElementById('calMonthLabel').textContent = `${calYear}년 ${calMonth + 1}월`;
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const prevMonthDays = new Date(calYear, calMonth, 0).getDate();

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const cells = [];
  for (let i = firstDay - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const prevM = calMonth === 0 ? 12 : calMonth;
    const prevY = calMonth === 0 ? calYear - 1 : calYear;
    const dateStr = `${prevY}-${String(prevM).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, dateStr, other: true });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, dateStr, other: false });
  }
  const rem = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= rem; d++) {
    const nextM = calMonth === 11 ? 1 : calMonth + 2;
    const nextY = calMonth === 11 ? calYear + 1 : calYear;
    const dateStr = `${nextY}-${String(nextM).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, dateStr, other: true });
  }

  document.getElementById('calGrid').innerHTML = cells.map(c => {
    const events = getEventsForDate(c.dateStr);
    const cls = [
      'cal-cell',
      c.other ? 'other-month' : '',
      c.dateStr === todayStr ? 'today' : '',
      c.dateStr === calSelectedDate ? 'selected' : ''
    ].filter(Boolean).join(' ');

    const pills = events.slice(0, 2).map(ev =>
      `<div class="cal-pill ${ev.kind}">${ev.time ? ev.time + ' ' : ''}${escapeHtml(ev.memberName)}</div>`
    ).join('');
    const more = events.length > 2 ? `<div class="cal-pill">+${events.length - 2}건</div>` : '';

    return `
      <div class="${cls}" data-cal-date="${c.dateStr}">
        <span class="cal-day-num">${c.day}</span>
        ${pills}${more}
      </div>
    `;
  }).join('');

  renderCalendarDayEvents();
  renderCalendarMonthSummary();
}

function renderCalendarMonthSummary() {
  const ymPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  document.getElementById('calMonthSummaryTitle').textContent = `📋 ${calYear}년 ${calMonth + 1}월 전체 심방 내역`;

  const allEvents = [];
  members.forEach(m => {
    (m.visitations || []).forEach(v => {
      if ((v.date || '').startsWith(ymPrefix)) {
        allEvents.push({
          id: v.id,
          date: v.date,
          type: v.type,
          memberId: m.id,
          memberName: m.name,
          author: v.author,
          location: v.location || '',
          note: v.note,
          prayer: v.prayer || '',
          photo: v.photo || ''
        });
      }
    });
  });

  allEvents.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  document.getElementById('calMonthSummaryCount').textContent = `${allEvents.length}건`;

  const listEl = document.getElementById('calMonthSummaryList');
  if (allEvents.length === 0) {
    listEl.innerHTML = `<div class="empty-state" style="padding:18px 10px;"><p>${calMonth + 1}월에 성도카드에서 기록된 심방 내역이 없습니다.</p></div>`;
    return;
  }

  listEl.innerHTML = allEvents.map(ev => `
    <div class="cal-summary-row">
      <div class="cal-summary-top">
        <div>
          <span class="cal-summary-date">${escapeHtml(ev.date.slice(5).replace('-', '.'))}</span>
          <span class="visit-type-badge">${escapeHtml(ev.type)}</span>
          <span class="cal-event-title" data-cal-member="${escapeHtml(ev.memberId || '')}">${escapeHtml(ev.memberName)}</span>
          ${ev.location ? `<span class="cal-event-meta"> · 📍 ${escapeHtml(ev.location)}</span>` : ''}
          ${ev.photo ? `<span title="첨부 사진">📷</span>` : ''}
        </div>
        <span class="cal-event-meta">담당: ${escapeHtml(ev.author || '-')}</span>
      </div>
      ${ev.note ? `<div style="font-size:0.84rem;white-space:pre-wrap;word-break:break-word;">${escapeHtml(ev.note)}</div>` : ''}
      ${ev.prayer ? `<div style="font-size:0.8rem;color:var(--primary);">🙏 ${escapeHtml(ev.prayer)}</div>` : ''}
    </div>
  `).join('');
}

function renderCalendarDayEvents() {
  document.getElementById('calSelectedDateLabel').textContent = `${calSelectedDate} 심방 일정`;
  const listEl = document.getElementById('calDayEvents');
  const events = getEventsForDate(calSelectedDate);

  if (events.length === 0) {
    listEl.innerHTML = `<div class="empty-state" style="padding:28px 10px;"><p>이 날짜에 예정된 심방이 없습니다.</p></div>`;
    return;
  }

  listEl.innerHTML = events.map(ev => `
    <div class="cal-event-card">
      <div class="cal-event-top">
        <div>
          <span class="visit-type-badge">${ev.kind === 'planned' ? '예정' : '완료'} · ${escapeHtml(ev.type)}</span>
          <span class="cal-event-title" data-cal-member="${escapeHtml(ev.memberId || '')}">${escapeHtml(ev.memberName)}</span>
        </div>
        ${ev.kind === 'planned' ? `
          <div style="display:flex;gap:4px;">
            <button type="button" class="btn-inline-edit" data-edit-schedule="${ev.id}">수정</button>
            <button type="button" class="btn-inline-del" data-del-schedule="${ev.id}">삭제</button>
          </div>` : ''}
      </div>
      <div class="cal-event-meta">${ev.time ? `⏰ ${escapeHtml(ev.time)} · ` : ''}${ev.location ? `📍 ${escapeHtml(ev.location)} · ` : ''}담당: ${escapeHtml(ev.author)}</div>
      ${ev.note ? `<div style="font-size:0.84rem;margin-top:4px;">${escapeHtml(ev.note)}</div>` : ''}
    </div>
  `).join('');
}

function openScheduleFormForEdit(scheduleId) {
  const s = schedules.find(x => x.id === scheduleId);
  if (!s) return;
  editingScheduleId = s.id;
  document.getElementById('calDateInput').value = s.date || calSelectedDate;
  document.getElementById('calTime').value = s.time || '14:00';
  syncTypeSelect(document.getElementById('calType'), document.getElementById('calTypeCustom'), s.type || '가정심방');
  document.getElementById('calMemberSelect').value = s.memberId || '';
  document.getElementById('calAuthor').value = s.author || '';
  const calLocEl = document.getElementById('calLocation');
  if (calLocEl) calLocEl.value = s.location || '';
  document.getElementById('calScheduleForm').classList.remove('hidden');
}

document.getElementById('btnOpenCalendar').addEventListener('click', () => {
  editingScheduleId = null;
  const sel = document.getElementById('calMemberSelect');
  sel.innerHTML = members.map(m =>
    `<option value="${m.id}">${escapeHtml(m.name)} (${escapeHtml(m.role)})</option>`
  ).join('');
  document.getElementById('calDateInput').value = calSelectedDate;
  document.getElementById('calTime').value = '14:00';
  syncTypeSelect(document.getElementById('calType'), document.getElementById('calTypeCustom'), '가정심방');
  const calLocEl = document.getElementById('calLocation');
  if (calLocEl) calLocEl.value = '';
  document.getElementById('calScheduleForm').classList.remove('hidden');
  renderCalendar();
  document.getElementById('modalCalendar').classList.remove('hidden');
});

document.getElementById('btnCalPrev').addEventListener('click', () => {
  calMonth--;
  if (calMonth < 0) { calMonth = 11; calYear--; }
  renderCalendar();
});

document.getElementById('btnCalNext').addEventListener('click', () => {
  calMonth++;
  if (calMonth > 11) { calMonth = 0; calYear++; }
  renderCalendar();
});

document.getElementById('btnCalToday').addEventListener('click', () => {
  const t = new Date();
  calYear = t.getFullYear();
  calMonth = t.getMonth();
  calSelectedDate = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  renderCalendar();
});

document.getElementById('calGrid').addEventListener('click', (e) => {
  const cell = e.target.closest('.cal-cell[data-cal-date]');
  if (!cell) return;
  calSelectedDate = cell.dataset.calDate;
  document.getElementById('calDateInput').value = calSelectedDate;
  renderCalendar();
});

document.getElementById('btnToggleCalForm').addEventListener('click', () => {
  editingScheduleId = null;
  document.getElementById('calDateInput').value = calSelectedDate;
  document.getElementById('calTime').value = '14:00';
  syncTypeSelect(document.getElementById('calType'), document.getElementById('calTypeCustom'), '가정심방');
  document.getElementById('calLocation').value = '';
  document.getElementById('calScheduleForm').classList.toggle('hidden');
});

document.getElementById('btnCancelCalForm').addEventListener('click', () => {
  editingScheduleId = null;
  document.getElementById('calScheduleForm').classList.add('hidden');
});

document.getElementById('calScheduleForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const memberId = document.getElementById('calMemberSelect').value;
  const target = members.find(m => m.id === memberId);
  if (!target) return;

  const dateVal = document.getElementById('calDateInput').value || calSelectedDate;
  const timeVal = document.getElementById('calTime').value;
  const typeVal = readTypeSelect(document.getElementById('calType'), document.getElementById('calTypeCustom'));
  const authorVal = document.getElementById('calAuthor').value.trim() || '담당자';
  const locationVal = document.getElementById('calLocation').value.trim();

  if (editingScheduleId) {
    const existing = schedules.find(s => s.id === editingScheduleId);
    if (existing) {
      existing.date = dateVal;
      existing.time = timeVal;
      existing.type = typeVal;
      existing.memberId = target.id;
      existing.memberName = target.name;
      existing.author = authorVal;
      existing.location = locationVal;
    }
    editingScheduleId = null;
    calSelectedDate = dateVal;
    showToast(`${dateVal} ${target.name} 성도님 심방 일정이 수정되었습니다.`);
  } else {
    schedules.push({
      id: 's_' + Date.now(),
      date: dateVal,
      time: timeVal,
      type: typeVal,
      memberId: target.id,
      memberName: target.name,
      author: authorVal,
      location: locationVal
    });
    calSelectedDate = dateVal;
    showToast(`${dateVal} ${target.name} 성도님 심방 일정이 공유되었습니다.`);
  }

  saveMembers();
  e.target.reset();
  document.getElementById('calTime').value = '14:00';
  document.getElementById('calAuthor').value = '이목자 순장';
  syncTypeSelect(document.getElementById('calType'), document.getElementById('calTypeCustom'), '가정심방');
  document.getElementById('calScheduleForm').classList.add('hidden');
  renderCalendar();
});

document.getElementById('calDayEvents').addEventListener('click', (e) => {
  const editBtn = e.target.closest('button[data-edit-schedule]');
  if (editBtn) {
    openScheduleFormForEdit(editBtn.dataset.editSchedule);
    return;
  }
  const delBtn = e.target.closest('button[data-del-schedule]');
  if (delBtn) {
    schedules = schedules.filter(s => s.id !== delBtn.dataset.delSchedule);
    saveMembers();
    renderCalendar();
    showToast('심방 일정이 삭제되었습니다.');
    return;
  }
  const memberLink = e.target.closest('.cal-event-title[data-cal-member]');
  if (memberLink && memberLink.dataset.calMember) {
    selectedId = memberLink.dataset.calMember;
    document.getElementById('modalCalendar').classList.add('hidden');
    workspaceEl.classList.add('mobile-detail');
    renderMemberList();
    renderDetail();
  }
});

// Excel Import / Export
let pendingExcelMembers = [];

function normalizeExcelDate(val) {
  if (val === undefined || val === null || val === '') return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'number' && typeof XLSX !== 'undefined' && XLSX.SSF) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(val).trim();
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  const m = s.match(/^(\d{4})[.\-\/년\s]+(\d{1,2})[.\-\/월\s]+(\d{1,2})/);
  if (m) {
    return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  }
  return '';
}

function mapExcelRowToMember(row, idx) {
  const get = (...keys) => {
    for (const k of keys) {
      const found = Object.keys(row).find(rk => rk.replace(/\s+/g, '') === k.replace(/\s+/g, ''));
      if (found && row[found] !== undefined && row[found] !== null && String(row[found]).trim() !== '') {
        return row[found];
      }
    }
    return '';
  };

  const name = String(get('이름', '성명')).trim();
  if (!name) return null;

  const role = String(get('소속', '직분') || '봉사회').trim();
  const genderRaw = String(get('성별') || '여').trim();
  const gender = genderRaw.includes('남') ? '남' : '여';
  const birthRaw = String(get('생년', '출생연도', '생년월일') || '').trim();
  const birthYearMatch = birthRaw.match(/(\d{4})/);
  const birthYear = birthYearMatch ? birthYearMatch[1] : '';
  const gubun = String(get('구분(성도/새영혼)', '구분(기존성도/새성도)', '구분(기존교인/새가족)', '구분', '새영혼', '새성도', '새가족') || '').trim();
  const isNewcomer = gubun.includes('새영혼') || gubun.includes('새성도') || gubun.includes('새가족') || gubun.toUpperCase() === 'O' || gubun.toUpperCase() === 'Y';
  const needsVisitRaw = String(get('심방필요(O/X)', '심방필요') || '').trim().toUpperCase();
  const needsVisit = needsVisitRaw === 'O' || needsVisitRaw === 'Y' || needsVisitRaw === 'TRUE' || needsVisitRaw === '필요';
  const ministriesRaw = String(get('봉사부서', '봉사') || '').trim();
  const ministries = ministriesRaw ? ministriesRaw.split(/[,/]/).map(s => s.trim()).filter(Boolean) : [];
  const householdName = String(get('소속가정', '가정') || '').trim() || `${name} 가정`;

  return {
    id: `m_xl_${Date.now()}_${idx}`,
    name,
    role,
    gender,
    avatar: '',
    isNewcomer,
    myGroup: true,
    group: '',
    org: '',
    birthDate: birthYear,
    birthType: '',
    phone: String(get('연락처', '전화번호', '휴대폰') || '').trim(),
    address: String(get('현주소', '주소') || '').trim(),
    salvationDate: normalizeExcelDate(get('구원생년월일', '구원일')),
    job: String(get('직업/학교', '직업', '학교') || '').trim(),
    anniversary: '',
    emergencyContact: '',
    isHouseholdHead: true,
    householdName,
    family: [],
    registeredDate: new Date().toISOString().slice(0, 10),
    registerType: isNewcomer ? '새가족' : '기존교인',
    baptismType: '미세례',
    baptismDate: '',
    baptismChurch: '',
    trainings: [],
    ministries,
    gifts: [],
    needsVisit,
    pinnedPrayer: String(get('고정기도제목', '기도제목') || '').trim(),
    visitations: []
  };
}

document.getElementById('btnOpenExcelImport').addEventListener('click', () => {
  pendingExcelMembers = [];
  document.getElementById('excelFileInput').value = '';
  document.getElementById('excelPreviewWrap').classList.add('hidden');
  document.getElementById('btnApplyExcelImport').disabled = true;
  document.getElementById('modalExcelImport').classList.remove('hidden');
});

document.getElementById('btnDownloadExcelTemplate').addEventListener('click', () => {
  if (typeof XLSX === 'undefined') return showToast('엑셀 라이브러리를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
  const sampleRows = [
    {
      '이름': '홍길동',
      '소속': '봉사회',
      '성별': '남',
      '연락처': '010-1234-5678',
      '생년': '1985',
      '구원 생년월일': '2010-03-01',
      '구분(성도/새영혼)': '성도',
      '현주소': '서울시 서초구 반포대로 123',
      '직업/학교': '회사원',
      '소속 가정': '홍길동 가정',
      '봉사 부서': '찬양대, 안내위원',
      '고정 기도제목': '가정의 평안과 건강을 위해',
      '심방 필요(O/X)': 'X'
    }
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '성도명단');
  XLSX.writeFile(wb, '성도등록_엑셀양식.xlsx');
  showToast('엑셀 양식이 다운로드되었습니다.');
});

document.getElementById('btnExportCurrentExcel').addEventListener('click', () => {
  if (typeof XLSX === 'undefined') return showToast('엑셀 라이브러리를 불러오는 중입니다.');
  if (members.length === 0) return showToast('내보낼 성도 정보가 없습니다.');
  const rows = members.map(m => ({
    '이름': m.name,
    '소속': m.role,
    '성별': m.gender,
    '연락처': m.phone || '',
    '생년': m.birthDate ? String(m.birthDate).slice(0, 4) : '',
    '구원 생년월일': m.salvationDate || '',
    '구분(성도/새영혼)': m.isNewcomer ? '새영혼' : '성도',
    '현주소': m.address || '',
    '직업/학교': m.job || '',
    '소속 가정': m.householdName || `${m.name} 가정`,
    '봉사 부서': (m.ministries || []).join(', '),
    '고정 기도제목': m.pinnedPrayer || '',
    '심방 필요(O/X)': m.needsVisit ? 'O' : 'X'
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '성도명단');
  XLSX.writeFile(wb, `${appTitle}_성도명단.xlsx`);
  showToast(`현재 명단(${members.length}명)을 엑셀로 저장했습니다.`);
});

document.getElementById('excelFileInput').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (typeof XLSX === 'undefined') return showToast('엑셀 라이브러리를 불러오는 중입니다. 인터넷 연결을 확인해 주세요.');

  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
    pendingExcelMembers = rawRows.map((r, i) => mapExcelRowToMember(r, i)).filter(Boolean);

    if (pendingExcelMembers.length === 0) {
      document.getElementById('excelPreviewWrap').classList.add('hidden');
      document.getElementById('btnApplyExcelImport').disabled = true;
      return showToast('인식된 성도 정보가 없습니다. "이름" 열이 있는지 확인해 주세요.');
    }

    document.getElementById('excelPreviewCount').textContent = `총 ${pendingExcelMembers.length}명 인식됨`;
    const tableEl = document.getElementById('excelPreviewTable');
    tableEl.innerHTML = `
      <thead><tr><th>이름</th><th>소속</th><th>연락처</th><th>생년</th><th>구원 생년월일</th><th>소속 가정</th></tr></thead>
      <tbody>
        ${pendingExcelMembers.slice(0, 30).map(m => `
          <tr>
            <td>${escapeHtml(m.name)}</td>
            <td>${escapeHtml(m.role)}</td>
            <td>${escapeHtml(m.phone || '-')}</td>
            <td>${escapeHtml(m.birthDate ? m.birthDate + '년' : '-')}</td>
            <td>${escapeHtml(m.salvationDate || '-')}</td>
            <td>${escapeHtml(m.householdName)}</td>
          </tr>
        `).join('')}
      </tbody>
    `;
    document.getElementById('excelPreviewWrap').classList.remove('hidden');
    document.getElementById('btnApplyExcelImport').disabled = false;
  } catch (err) {
    console.error('Excel parse error:', err);
    showToast('엑셀 파일을 읽는 중 오류가 발생했습니다.');
  }
});

document.getElementById('btnApplyExcelImport').addEventListener('click', () => {
  if (pendingExcelMembers.length === 0) return;
  const mode = document.getElementById('excelImportMode').value;
  if (mode === 'replace') {
    members = [...pendingExcelMembers];
  } else {
    members = [...pendingExcelMembers, ...members];
  }
  selectedId = members[0]?.id || null;
  saveMembers();
  renderMemberList();
  renderDetail();
  document.getElementById('modalExcelImport').classList.add('hidden');
  showToast(`${pendingExcelMembers.length}명의 성도 정보가 바로 적용되었습니다!`);
});

document.getElementById('calMonthSummaryList').addEventListener('click', (e) => {
  const memberLink = e.target.closest('.cal-event-title[data-cal-member]');
  if (memberLink && memberLink.dataset.calMember) {
    selectedId = memberLink.dataset.calMember;
    document.getElementById('modalCalendar').classList.add('hidden');
    workspaceEl.classList.add('mobile-detail');
    renderMemberList();
    renderDetail();
  }
});

// Fellowship Journal (교제장)
function formatKoreanTimestamp(isoStr) {
  const d = isoStr ? new Date(isoStr) : new Date();
  const days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  const h = d.getHours();
  const ampm = h < 12 ? '오전' : '오후';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${days[d.getDay()]} ${ampm} ${h12}:${min}`;
}

function showJournalSection(mode) {
  document.getElementById('journalListView').classList.toggle('hidden', mode !== 'list');
  document.getElementById('journalDetailView').classList.toggle('hidden', mode !== 'detail');
  document.getElementById('journalForm').classList.toggle('hidden', mode !== 'form');
}

function renderJournalList() {
  const listEl = document.getElementById('journalListView');
  const sorted = [...journals].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (sorted.length === 0) {
    listEl.innerHTML = `<div class="empty-state" style="padding:36px 12px;"><p>작성된 교제장이 없습니다. 상단 '+ 교제 작성'을 눌러 기록해 보세요.</p></div>`;
    return;
  }
  listEl.innerHTML = sorted.map(j => `
    <div class="journal-item" data-journal-id="${j.id}">
      <div class="journal-item-top">
        <span class="journal-item-title">${escapeHtml(j.title)}</span>
        <span class="journal-item-date">${escapeHtml((j.date || '').replace(/-/g, '.'))}</span>
      </div>
      <div class="journal-item-preview">${escapeHtml((j.content || '').replace(/\n+/g, ' '))}</div>
    </div>
  `).join('');
}

function buildJournalSheetHtml(j) {
  const formattedDate = (j.date || '').replace(/-/g, '.');
  const timeText = j.createdAtText || formatKoreanTimestamp(j.createdAt);
  return `
    <h2 class="journal-sheet-heading">교제장</h2>
    <p class="journal-sheet-time">${escapeHtml(timeText)}</p>
    <table class="journal-table">
      <tr><th>날짜</th><td>${escapeHtml(formattedDate)}</td></tr>
      <tr><th>모임명</th><td>${escapeHtml(j.title)}</td></tr>
      <tr><th>간증</th><td>${escapeHtml(j.content || '')}</td></tr>
      <tr><th>기도부탁</th><td>${escapeHtml(j.prayerRequest || '')}</td></tr>
      <tr><th>생각</th><td>${escapeHtml(j.thought || '')}</td></tr>
    </table>
  `;
}

function buildJournalPdfHtml(j) {
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"/>
<style>
  @page { size: A4; margin: 15mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Malgun Gothic', sans-serif; color: #1c2434; font-size: 10pt; line-height: 1.55; }
  .journal-sheet-heading { font-size: 17pt; font-weight: 800; margin: 0 0 8px; padding-bottom: 8px; border-bottom: 2.5px solid #1c2434; display: inline-block; min-width: 180px; }
  .journal-sheet-time { font-size: 9pt; color: #647087; margin: 0 0 14px; }
  .journal-table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  .journal-table th, .journal-table td { border: 1px solid #647087; padding: 10px 12px; text-align: left; vertical-align: top; }
  .journal-table th { width: 88px; font-weight: 700; background: #fff; }
  .journal-table td { white-space: pre-wrap; word-break: break-word; line-height: 1.6; }
</style></head><body>${buildJournalSheetHtml(j)}</body></html>`;
}

function renderJournalDetail(id) {
  const j = journals.find(x => x.id === id);
  if (!j) {
    showJournalSection('list');
    renderJournalList();
    return;
  }
  selectedJournalId = j.id;
  document.getElementById('journalSheet').innerHTML = buildJournalSheetHtml(j);
  showJournalSection('detail');
}

document.getElementById('btnOpenJournal').addEventListener('click', () => {
  showJournalSection('list');
  renderJournalList();
  document.getElementById('modalJournal').classList.remove('hidden');
});

document.getElementById('btnNewJournal').addEventListener('click', () => {
  editingJournalId = null;
  document.getElementById('journalDateInput').value = new Date().toISOString().slice(0, 10);
  document.getElementById('journalTitleInput').value = '';
  document.getElementById('journalContentInput').value = '';
  document.getElementById('journalPrayerInput').value = '';
  document.getElementById('journalThoughtInput').value = '';
  showJournalSection('form');
});

document.getElementById('btnBackJournalList').addEventListener('click', () => {
  showJournalSection('list');
  renderJournalList();
});

document.getElementById('btnCancelJournalForm').addEventListener('click', () => {
  if (editingJournalId) renderJournalDetail(editingJournalId);
  else {
    showJournalSection('list');
    renderJournalList();
  }
});

document.getElementById('journalListView').addEventListener('click', (e) => {
  const item = e.target.closest('.journal-item[data-journal-id]');
  if (!item) return;
  renderJournalDetail(item.dataset.journalId);
});

document.getElementById('btnJournalPdf').addEventListener('click', () => {
  const j = journals.find(x => x.id === selectedJournalId);
  if (!j) return;
  pdfPreviewMode = 'journal';
  document.getElementById('pdfPreviewPaper').innerHTML = buildJournalSheetHtml(j);
  document.getElementById('modalPdfPreview').classList.remove('hidden');
});

document.getElementById('btnEditJournal').addEventListener('click', () => {
  const j = journals.find(x => x.id === selectedJournalId);
  if (!j) return;
  editingJournalId = j.id;
  document.getElementById('journalDateInput').value = j.date || '';
  document.getElementById('journalTitleInput').value = j.title || '';
  document.getElementById('journalContentInput').value = j.content || '';
  document.getElementById('journalPrayerInput').value = j.prayerRequest || '';
  document.getElementById('journalThoughtInput').value = j.thought || '';
  showJournalSection('form');
});

document.getElementById('btnDeleteJournal').addEventListener('click', () => {
  if (!selectedJournalId) return;
  journals = journals.filter(x => x.id !== selectedJournalId);
  selectedJournalId = null;
  saveMembers();
  showJournalSection('list');
  renderJournalList();
  showToast('교제장 기록이 삭제되었습니다.');
});

document.getElementById('journalForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const date = document.getElementById('journalDateInput').value;
  const title = document.getElementById('journalTitleInput').value.trim();
  const content = document.getElementById('journalContentInput').value;
  const prayerRequest = document.getElementById('journalPrayerInput').value;
  const thought = document.getElementById('journalThoughtInput').value;

  if (editingJournalId) {
    const j = journals.find(x => x.id === editingJournalId);
    if (j) {
      j.date = date;
      j.title = title;
      j.content = content;
      j.prayerRequest = prayerRequest;
      j.thought = thought;
      selectedJournalId = j.id;
    }
  } else {
    const nowIso = new Date().toISOString();
    const newJ = {
      id: 'j_' + Date.now(),
      date,
      title,
      content,
      prayerRequest,
      thought,
      createdAt: nowIso,
      createdAtText: formatKoreanTimestamp(nowIso)
    };
    journals.unshift(newJ);
    selectedJournalId = newJ.id;
  }

  saveMembers();
  renderJournalDetail(selectedJournalId);
  showToast('교제장이 저장되었습니다.');
});

// Initial Render & Real-time Sync (with IndexedDB hydration)
(async function initApp() {
  renderAppTitle();
  updateCloudUi();

  const [idbMembers, idbSchedules, idbJournals, idbSyncVersion] = await Promise.all([
    idbGet('members'),
    idbGet('schedules'),
    idbGet('journals'),
    idbGet('syncVersion')
  ]);
  if (Array.isArray(idbMembers)) members = idbMembers;
  if (Array.isArray(idbSchedules)) schedules = idbSchedules.filter(x => x && x.id !== '__journals__');
  if (Array.isArray(idbJournals)) journals = idbJournals;
  if (typeof idbSyncVersion === 'number' && idbSyncVersion > syncVersion) {
    syncVersion = idbSyncVersion;
  }
  if (!members.some(x => x.id === selectedId)) selectedId = members[0]?.id || null;

  renderMemberList();
  renderDetail();
  await pullSharedState(true);
  setInterval(() => pullSharedState(false), 2000);
})();
