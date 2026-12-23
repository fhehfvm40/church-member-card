/*
 * 은혜교회 교적 앱 - 편집자 로그인 / 보기 전용 모드
 *
 * 사용법: index.html에서 app.js 스크립트 태그 "다음 줄"에 아래 한 줄을 추가하세요.
 *   <script src="auth-editor.js?v=1"></script>
 *
 * 동작:
 *  - 로그인하지 않은 사람(어르신 포함): 보기/검색/PDF만 가능. 등록·수정·삭제 버튼이 숨겨지고,
 *    혹시 눌러도 저장(서버 전송)이 차단됩니다.
 *  - Supabase Auth 이메일+비밀번호로 로그인한 편집자: 기존처럼 모두 편집 가능.
 *    저장 요청에 로그인 토큰이 함께 실려서, Supabase RLS 정책(authenticated만 쓰기 허용)을 통과합니다.
 *
 * 주의: 이 파일만으로는 보안이 완성되지 않습니다. supabase-rls.sql을 Supabase에서 실행해야
 *       주소만 아는 사람이 직접 데이터를 바꾸는 것까지 막을 수 있습니다.
 */
(function () {
  'use strict';

  var SESSION_KEY = 'grace_church_editor_session_v1';

  // 편집(쓰기) 동작에 해당하는 버튼/요소들. 보기 전용일 때 숨기고 클릭도 막습니다.
  var EDITOR_SELECTORS = [
    '#btnAddMember', '#btnAddMemberMobile',   // 성도 등록
    '#btnEditBasic', '#btnEditFaith',         // 기본·봉사 수정
    '#btnDeleteMember',                       // 성도 삭제
    '#btnAddFamily',                          // 가족 추가
    '#btnEditHousehold',                      // 세대주 수정 (동적 생성)
    '#btnEditAppTitle',                       // 제목 수정
    '#btnEditPinnedPrayer',                   // 고정 기도제목 수정
    '#btnToggleVisitForm',                    // 심방 기록 추가
    '#btnToggleStatusForm',                   // 근황 메모 추가
    '#btnOpenExcelImport',                    // 엑셀 등록
    '#btnCloudSync',                          // 동기화 설정 변경
    '#btnToggleCalForm',                      // 달력 일정 추가
    '#btnNewJournal', '#btnEditJournal', '#btnDeleteJournal', // 교제장 쓰기
    '.visit-need-toggle',                     // 심방 필요 표시 토글
    '[data-del-family]', '[data-del-visit]',
    '[data-edit-status]', '[data-del-status]',
    '[data-edit-schedule]', '[data-del-schedule]'
  ];

  // 쓰기 폼들. 보기 전용일 때 제출을 막습니다.
  var WRITE_FORM_IDS = [
    'basicForm', 'faithForm', 'familyHeadForm', 'brandTitleForm',
    'formAddMember', 'formAddFamily', 'visitForm', 'statusForm',
    'calScheduleForm', 'journalForm', 'formCloudSync'
  ];

  var session = loadSession();

  function loadSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.access_token || !s.refresh_token) return null;
      return s;
    } catch (e) {
      return null;
    }
  }

  function saveSession(s) {
    session = s;
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  function isEditor() {
    if (!session || !session.access_token) return false;
    // 만료 30초 전부터는 편집자로 치지 않음 (갱신은 아래 타이머가 담당)
    return !session.expires_at || session.expires_at * 1000 > Date.now() + 30000;
  }

  function toast(msg) {
    try { showToast(msg); } catch (e) { console.warn(msg); }
  }

  // ---------- 보기 전용 CSS ----------
  var style = document.createElement('style');
  style.textContent =
    'body.viewer-mode ' + EDITOR_SELECTORS.join(',\nbody.viewer-mode ') +
    ' { display: none !important; }\n' +
    'body.viewer-mode #avatarWrap { pointer-events: none; }\n' +
    'body.viewer-mode .avatar-edit-badge { display: none !important; }\n' +
    '#btnEditorAuth { white-space: nowrap; }\n' +
    '#editorAuthError { color: #c0392b; font-size: 14px; min-height: 20px; }';
  document.head.appendChild(style);

  // ---------- 로그인 버튼 + 모달 ----------
  var authBtn = document.createElement('button');
  authBtn.type = 'button';
  authBtn.id = 'btnEditorAuth';
  authBtn.className = 'btn btn-outline btn-sm';
  var topbarActions = document.getElementById('topbarActions');
  if (topbarActions) topbarActions.appendChild(authBtn);

  var modal = document.createElement('div');
  modal.id = 'modalEditorAuth';
  modal.className = 'modal-backdrop hidden no-print';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.innerHTML =
    '<div class="modal-card">' +
      '<div class="modal-header">' +
        '<h3>🔐 편집자 로그인</h3>' +
        '<button type="button" class="btn-close" id="btnCloseEditorAuth" aria-label="닫기">✕</button>' +
      '</div>' +
      '<form id="formEditorAuth" class="modal-body">' +
        '<p style="margin:0 0 10px;">성도 등록·수정·삭제는 편집자만 할 수 있습니다.<br>' +
        '보기만 하실 분은 로그인하지 않으셔도 됩니다.</p>' +
        '<label>이메일' +
          '<input type="email" id="editorEmail" autocomplete="username" required ' +
          'placeholder="editor@example.com" />' +
        '</label>' +
        '<label>비밀번호' +
          '<input type="password" id="editorPassword" autocomplete="current-password" required />' +
        '</label>' +
        '<div id="editorAuthError"></div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="btnCancelEditorAuth">취소</button>' +
          '<button type="submit" class="btn btn-primary btn-sm" id="btnSubmitEditorAuth">로그인</button>' +
        '</div>' +
      '</form>' +
    '</div>';
  document.body.appendChild(modal);

  function openModal() {
    document.getElementById('editorAuthError').textContent = '';
    modal.classList.remove('hidden');
    var emailEl = document.getElementById('editorEmail');
    if (emailEl) emailEl.focus();
  }
  function closeModal() { modal.classList.add('hidden'); }

  document.getElementById('btnCloseEditorAuth').addEventListener('click', closeModal);
  document.getElementById('btnCancelEditorAuth').addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });

  function applyMode() {
    var editor = isEditor();
    document.body.classList.toggle('viewer-mode', !editor);
    if (editor) {
      var email = (session.user && session.user.email) || '편집자';
      authBtn.textContent = '👤 ' + email + ' · 로그아웃';
      authBtn.title = '편집자로 로그인됨. 누르면 로그아웃합니다.';
    } else {
      authBtn.textContent = '🔐 편집자 로그인';
      authBtn.title = '등록·수정·삭제하려면 로그인하세요. 보기만 하실 분은 필요 없습니다.';
    }
  }

  // 서버 최신 상태로 화면을 되돌림 (보기 전용 상태에서 로컬만 바뀐 경우 복구)
  function resyncFromServer() {
    try {
      syncVersion = 0; // app.js 전역 변수: 다음 pull에서 서버 상태를 무조건 적용하게 함
      pullSharedState(false);
    } catch (e) {}
  }

  // ---------- Supabase Auth (REST 직접 호출, 기존 app.js 방식과 동일) ----------
  function authHeaders(withToken) {
    var headers = { apikey: sbKey, 'Content-Type': 'application/json' };
    if (withToken && session && session.access_token) {
      headers.Authorization = 'Bearer ' + session.access_token;
    }
    return headers;
  }

  function storeTokenResponse(data) {
    saveSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at || (Math.floor(Date.now() / 1000) + (data.expires_in || 3600)),
      user: data.user || (session && session.user) || null
    });
  }

  async function login(email, password) {
    var res = await fetch(sbUrl + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: authHeaders(false),
      body: JSON.stringify({ email: email, password: password })
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || data.msg || '로그인에 실패했습니다. 이메일과 비밀번호를 확인해 주세요.');
    }
    storeTokenResponse(data);
  }

  async function refreshSession() {
    if (!session || !session.refresh_token) return false;
    try {
      var res = await fetch(sbUrl + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: authHeaders(false),
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.access_token) throw new Error('refresh failed');
      storeTokenResponse(data);
      return true;
    } catch (e) {
      return false;
    }
  }

  async function logout() {
    try {
      await fetch(sbUrl + '/auth/v1/logout', { method: 'POST', headers: authHeaders(true) });
    } catch (e) {}
    saveSession(null);
    applyMode();
    resyncFromServer();
    toast('로그아웃했습니다. 이제 보기 전용입니다.');
  }

  authBtn.addEventListener('click', function () {
    if (isEditor()) {
      if (window.confirm('로그아웃하시겠습니까? 로그아웃하면 보기 전용이 됩니다.')) logout();
    } else {
      openModal();
    }
  });

  document.getElementById('formEditorAuth').addEventListener('submit', async function (e) {
    e.preventDefault();
    var email = document.getElementById('editorEmail').value.trim();
    var password = document.getElementById('editorPassword').value;
    var errEl = document.getElementById('editorAuthError');
    var submitBtn = document.getElementById('btnSubmitEditorAuth');
    errEl.textContent = '';
    submitBtn.disabled = true;
    submitBtn.textContent = '로그인 중…';
    try {
      await login(email, password);
      document.getElementById('editorPassword').value = '';
      closeModal();
      applyMode();
      resyncFromServer(); // 편집 시작 전에 서버 최신 상태로 맞춤
      toast('편집자로 로그인했습니다. 이제 등록·수정·삭제할 수 있습니다.');
    } catch (err) {
      errEl.textContent = err.message || '로그인에 실패했습니다.';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '로그인';
    }
  });

  // ---------- 기존 app.js 함수에 로그인 체크 끼워넣기 ----------
  // app.js의 모든 쓰기는 saveMembers() -> pushSharedState() 한 길로 모입니다.
  // 제목 수정만 pushSharedState()를 직접 부릅니다. 두 곳 모두 막으면 쓰기 전체가 막힙니다.

  var originalGetSupabaseHeaders = getSupabaseHeaders;
  getSupabaseHeaders = function (extra) {
    var headers = originalGetSupabaseHeaders(extra || {});
    if (isEditor()) {
      // 로그인 토큰을 실어야 Supabase가 authenticated 역할로 인식해 쓰기를 허용합니다.
      headers.Authorization = 'Bearer ' + session.access_token;
    }
    return headers;
  };

  var originalPushSharedState = pushSharedState;
  pushSharedState = function () {
    if (!isEditor()) {
      console.warn('보기 전용 상태라 서버 저장을 건너뜁니다.');
      resyncFromServer();
      return Promise.resolve(false);
    }
    return originalPushSharedState.apply(this, arguments);
  };

  var originalSaveMembers = saveMembers;
  saveMembers = function () {
    if (!isEditor()) {
      toast('보기 전용입니다. 등록·수정·삭제는 편집자 로그인 후 가능합니다.');
      resyncFromServer(); // 로컬에서만 바뀐 내용을 서버 상태로 되돌림
      return;
    }
    return originalSaveMembers.apply(this, arguments);
  };

  // ---------- 버튼/폼 단계에서도 한 번 더 차단 (숨김이 뚫려도 안전하게) ----------
  document.addEventListener('click', function (e) {
    if (isEditor()) return;
    if (e.target.closest && e.target.closest(EDITOR_SELECTORS.join(','))) {
      e.preventDefault();
      e.stopPropagation();
      toast('보기 전용입니다. 편집하려면 편집자 로그인이 필요합니다.');
    }
  }, true);

  document.addEventListener('submit', function (e) {
    if (isEditor()) return;
    if (WRITE_FORM_IDS.indexOf(e.target.id) !== -1) {
      e.preventDefault();
      e.stopPropagation();
      toast('보기 전용입니다. 편집하려면 편집자 로그인이 필요합니다.');
    }
  }, true);

  document.addEventListener('change', function (e) {
    if (isEditor()) return;
    if (['chkNeedsVisit', 'avatarInput', 'excelFileInput', 'addAvatarInput'].indexOf(e.target.id) !== -1) {
      e.preventDefault();
      e.stopPropagation();
      e.target.value = '';
      toast('보기 전용입니다. 편집하려면 편집자 로그인이 필요합니다.');
      resyncFromServer();
    }
  }, true);

  // ---------- 시작 ----------
  applyMode();

  // 저장된 로그인이 만료됐거나 곧 만료되면 조용히 갱신 시도
  (async function initSession() {
    if (!session) return;
    var msLeft = session.expires_at ? session.expires_at * 1000 - Date.now() : 0;
    if (msLeft < 10 * 60 * 1000) {
      var ok = await refreshSession();
      if (!ok) {
        saveSession(null);
        toast('로그인이 만료되어 보기 전용으로 전환했습니다.');
      }
      applyMode();
    }
  })();

  // 5분마다 만료 임박 여부 확인해 갱신 (편집 중 갑자기 끊기지 않게)
  setInterval(async function () {
    if (!session || !session.expires_at) return;
    if (session.expires_at * 1000 - Date.now() < 10 * 60 * 1000) {
      var ok = await refreshSession();
      if (!ok) {
        saveSession(null);
        toast('로그인이 만료되어 보기 전용으로 전환했습니다.');
      }
      applyMode();
    }
  }, 5 * 60 * 1000);
})();
