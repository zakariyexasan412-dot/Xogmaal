(function () {
  'use strict';

  var ICON_PRIMARY = './assets/icons/icon-192x192.png';
  var ICON_FALLBACK = './assets/branding/xogmaal_logo.png';
  var isFileProtocol = window.location.protocol === 'file:';
  var AUTO_HIDE_MS = 7000;

  function isIOS() {
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    ) && !window.MSStream;
  }

  function isMobileDevice() {
    var ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) return true;
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
    var narrow = window.innerWidth <= 900;
    var hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    return narrow && hasTouch;
  }

  function getInstalledKey() {
    return isMobileDevice() ? 'xogmaal_installed_mobile' : 'xogmaal_installed_desktop';
  }

  function isStandalone() {
    return (
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) ||
      window.navigator.standalone === true
    );
  }

  function markInstalled(val) {
    try {
      if (val) localStorage.setItem(getInstalledKey(), '1');
      else localStorage.removeItem(getInstalledKey());
    } catch (e) {}
    syncInstallButtons();
  }

  function isAppInstalled() {
    if (isStandalone()) {
      try { localStorage.setItem(getInstalledKey(), '1'); } catch (e) {}
      return true;
    }
    try {
      return localStorage.getItem(getInstalledKey()) === '1';
    } catch (e) {
      return false;
    }
  }

  function getLang() {
    try {
      return localStorage.getItem('xogmaal_lang') === 'en' ? 'en' : 'so';
    } catch (e) {
      return 'so';
    }
  }

  function applyDeviceManifest() {
    if (isFileProtocol) return;
    var href = isMobileDevice() ? '/manifest-mobile.json' : '/manifest.json';
    var link = document.querySelector('link[rel="manifest"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'manifest';
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== href) {
      link.setAttribute('href', href);
    }
  }

  applyDeviceManifest();

  // Register Service Worker immediately for fastest standalone PWA installability
  if (!isFileProtocol && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  }

  // If currently opened inside Chrome/Edge/iOS standalone app, persist flag
  if (isStandalone()) {
    try { localStorage.setItem(getInstalledKey(), '1'); } catch (e) {}
  }

  var deferredPrompt = window.__xgDeferredPrompt || null;
  var promptWaiters = [];
  var bannerId = 'xogmaal-pwa-install-banner';
  var modalId = 'xogmaal-install-modal';
  var toastId = 'xogmaal-installed-toast';
  var autoHideTimer = null;
  var lastModalOpen = false;

  function resolvePromptWaiters(evt) {
    var list = promptWaiters.slice();
    promptWaiters = [];
    for (var i = 0; i < list.length; i++) {
      try { list[i](evt); } catch (e) {}
    }
  }

  function waitForDeferredPrompt(timeoutMs) {
    if (deferredPrompt) return Promise.resolve(deferredPrompt);
    if (isFileProtocol || isIOS()) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var settled = false;
      var finish = function (val) {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      promptWaiters.push(finish);
      setTimeout(function () { finish(deferredPrompt || null); }, timeoutMs || 1200);
    });
  }

  function getSchoolCode() {
    try {
      var params = new URLSearchParams(window.location.search || '');
      return params.get('code') || params.get('school') || params.get('schoolId') || '';
    } catch (e) {
      return '';
    }
  }

  function getMobilePortalUrl() {
    var code = getSchoolCode();
    var base = isFileProtocol ? 'mobile_portal.html' : (window.location.origin + '/mobile_portal.html');
    return code ? base + '?code=' + encodeURIComponent(code) : base;
  }

  function getDesktopDownloadUrl() {
    var code = getSchoolCode();
    var base = '/api/download/desktop-app';
    return code ? base + '?code=' + encodeURIComponent(code) : base;
  }

  function triggerDesktopShortcutDownload() {
    if (isFileProtocol) return false;
    var a = document.createElement('a');
    a.href = getDesktopDownloadUrl();
    a.setAttribute('download', getSchoolCode() ? ('Xogmaal-' + getSchoolCode() + '-App.url') : 'Xogmaal-Desktop-App.url');
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 300);
    return true;
  }

  function getTexts() {
    var lang = getLang();
    var mobile = isMobileDevice();
    var ios = isIOS();

    if (lang === 'en') {
      return {
        appTitle: mobile ? 'Xogmaal Mobile App' : 'Xogmaal Desktop App',
        bannerSub: mobile
          ? (ios ? 'Install Mobile App on your iPhone / iPad' : 'Install Mobile App on your phone')
          : 'Install Xogmaal as a standalone app',
        bannerBtn: 'Install',
        laterBtn: 'Close',
        navInstalled: 'Installed',
        navInstall: mobile ? 'Mobile App' : 'Install App',
        youInstalledTitle: 'You installed!',
        youInstalledMsg: mobile
          ? 'You installed Xogmaal Mobile App on this phone. Open it from your Home Screen like a native app.'
          : 'You installed Xogmaal App on this computer. Open it from your Desktop / Start Menu like a real app.',
        reinstallLink: 'Install again?',
        okBtn: 'OK',
        modalTitle: mobile ? 'Install Xogmaal Mobile App' : 'Install Xogmaal App',
        modalSub: mobile
          ? (ios ? 'iPhone / iPad Standalone App' : 'Android Standalone App')
          : 'Standalone Desktop App (No browser bar)',
        nativeBtn: mobile
          ? 'Install Mobile App Now'
          : 'Install App on Computer Now',
        desktopDlBtn: 'Download Desktop Shortcut (.url)',
        desktopDlDone: 'Shortcut downloaded! Double-click it from Downloads or move it to your Desktop.',
        fileProtoMsg: 'You opened this page as a local file (file://). Open it over the live https:// link to install as a standalone app.',
        guideNote: mobile
          ? (ios
              ? 'Add Xogmaal to your Home Screen — it opens full-screen like a real mobile app.'
              : 'Tap Install in Chrome menu below — it opens full-screen like a real mobile app.')
          : 'Click the Install icon on the right side of Chrome / Edge address bar so Xogmaal opens in its own app window (no browser tabs or URL bar).',
        openMobileBtn: 'Open Mobile Portal',
        copyBtn: 'Copy Link',
        copiedMsg: 'Mobile App link copied!',
        footerNote: mobile
          ? 'Opens as a real standalone Mobile App without browser bars.'
          : 'Opens as a real standalone Desktop App without browser tabs.',
        iosSteps: [
          'Open this link in <strong>Safari</strong> on your iPhone or iPad.',
          'Tap the <strong>Share</strong> button (square with upward arrow).',
          'Tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.'
        ],
        androidSteps: [
          'Open this link in <strong>Google Chrome</strong> on your phone.',
          'Tap the <strong>⋮</strong> menu in the top-right corner.',
          'Choose <strong>Install app</strong> (not bookmark), then confirm <strong>Install</strong>.'
        ],
        desktopSteps: [
          'In <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>, click the <strong>Install icon</strong> (monitor with arrow) on the right of the address bar.',
          'Click <strong>Install</strong> — Xogmaal opens in its own standalone app window with a taskbar &amp; Desktop icon.',
          'If you only want a quick file, click <strong>Download Desktop Shortcut (.url)</strong> above.'
        ]
      };
    }

    return {
      appTitle: mobile ? 'Xogmaal Mobile App' : 'Xogmaal App',
      bannerSub: mobile
        ? (ios ? 'Ku rakib sidii app sax ah iPhone / iPad-kaaga' : 'Ku rakib sidii app sax ah taleefankaaga')
        : 'U rakib sidii application sax ah kombiyuutarkaaga',
      bannerBtn: 'Install',
      laterBtn: 'Xir',
      navInstalled: 'You installed',
      navInstall: mobile ? 'Mobile App' : 'Install App',
      youInstalledTitle: 'You installed!',
      youInstalledMsg: mobile
        ? 'App-ka Xogmaal hore ayaad ugu soo degsatay taleefankan. Ka fur Home Screen-ka sidii app sax ah.'
        : 'App-ka Xogmaal hore ayaad ugu soo degsatay kombiyuutarkan. Ka fur Desktop-ka ama Start Menu sidii app sax ah.',
      reinstallLink: 'Ma rabtaa inaad mar kale rakibto?',
      okBtn: 'OK',
      modalTitle: mobile ? 'Install Xogmaal Mobile App' : 'Install Xogmaal App',
      modalSub: mobile
        ? (ios ? 'iPhone / iPad Standalone App' : 'Android Standalone App')
        : 'Desktop Standalone App (Shaashad u gaar ah)',
      nativeBtn: mobile
        ? 'Soo Degso & Install Mobile App'
        : 'Soo Degso & Install App-ka Computer-ka',
      desktopDlBtn: 'Soo Degso Shortcut-ka Computer-ka (.url)',
      desktopDlDone: 'Waa la soo dejiyey! Ka fur galka Downloads ama u wareeji Desktop-kaaga.',
      fileProtoMsg: 'Waxaad boggan ku furtay fayl gudaha ah (file://). Fadlan ku fur link-ga live-ka ah (https://) si uu app sax ah kuugu rakibmo.',
      guideNote: mobile
        ? (ios
            ? 'Ku dar Home Screen-kaaga — wuxuu u furmayaa shaashad buuxda sidii app sax ah.'
            : 'Raac 3-dan tallaabo ee Chrome si uu u furmo shaashad buuxda sidii app sax ah.')
        : 'Riix calaamadda Install (kombiyuutarka falaarta leh) ee dhanka midig ee URL bar-ka Chrome / Edge si uu ugu furmo daaqad app sax ah oo aan browser bar lahayn.',
      openMobileBtn: 'Fur Mobile Portal',
      copyBtn: 'Koobiye Link-ga',
      copiedMsg: 'Link-ga Mobile App-ka waa la koobiyey!',
      footerNote: mobile
        ? 'Wuxuu u furmayaa sidii Mobile App sax ah oo shaashad buuxda ah.'
        : 'Wuxuu u furmayaa sidii Computer App sax ah oo aan browser tabs lahayn.',
      iosSteps: [
        'Ku fur link-gan browser-ka <strong>Safari</strong> ee iPhone / iPad-kaaga.',
        'Taabo badhanka <strong>Share</strong> (sanduuqa falaarta kor u leh).',
        'Dooro <strong>Add to Home Screen</strong>, kadibna taabo <strong>Add</strong>.'
      ],
      androidSteps: [
        'Ku fur link-gan browser-ka <strong>Google Chrome</strong> ee taleefankaaga.',
        'Taabo <strong>⋮</strong> geeska sare ee midig.',
        'Dooro <strong>Install app</strong>, kadibna xaqiiji <strong>Install</strong>.'
      ],
      desktopSteps: [
        '<strong>Google Chrome</strong> ama <strong>Microsoft Edge</strong> dhexdiisa, riix calaamadda <strong>Install</strong> (monitor + arrow) ee dhanka midig ee URL bar-ka.',
        'Xaqiiji <strong>Install</strong> — Xogmaal wuxuu kuu furmayaa daaqad app sax ah oo icon-keedu ku jiro Desktop &amp; Taskbar.',
        'Haddii aad rabto fayl degdeg ah oo kaliya, riix <strong>Soo Degso Shortcut-ka Computer-ka (.url)</strong> ee kore.'
      ]
    };
  }

  function clearAutoHideTimer() {
    if (autoHideTimer) {
      clearTimeout(autoHideTimer);
      autoHideTimer = null;
    }
  }

  function removeBanner(smooth) {
    clearAutoHideTimer();
    var existing = document.getElementById(bannerId);
    if (!existing) return;
    if (smooth) {
      existing.style.transition = 'opacity 0.45s ease, transform 0.45s ease';
      existing.style.opacity = '0';
      existing.style.transform = 'translateY(16px)';
      setTimeout(function () { if (existing.parentNode) existing.remove(); }, 480);
    } else {
      existing.remove();
    }
  }

  function removeModal() {
    var existing = document.getElementById(modalId);
    if (existing) existing.remove();
    lastModalOpen = false;
  }

  function iconHtml(size, radius) {
    return (
      '<img src="' + ICON_PRIMARY + '" ' +
      'onerror="this.onerror=null;this.src=\'' + ICON_FALLBACK + '\';" ' +
      'alt="Xogmaal" style="width:' + size + 'px;height:' + size + 'px;border-radius:' + radius + 'px;background:#fff;padding:3px;object-fit:contain;flex-shrink:0;box-shadow:0 6px 16px rgba(0,0,0,0.2);">'
    );
  }

  function showDirectDownloadNotice() {
    var oldToast = document.getElementById(toastId);
    if (oldToast) oldToast.remove();

    var t = getTexts();
    var lang = getLang();
    var title = lang === 'en' ? 'Downloading Xogmaal App...' : 'Xogmaal App waa soo degayaa!';
    var desc = t.desktopDlDone;
    var guideBtnLabel = lang === 'en' ? 'Standalone Window Guide' : 'Habka Standalone App';

    var toast = document.createElement('div');
    toast.id = toastId;
    toast.style.cssText = [
      'position:fixed', 'right:18px', 'bottom:18px', 'z-index:99999',
      'background:#0f172a', 'color:#f8fafc', 'border:1px solid rgba(16,185,129,0.45)',
      'border-radius:16px', 'padding:14px 16px', 'max-width:380px',
      'box-shadow:0 18px 42px rgba(15,23,42,0.45)',
      'font-family:Inter,Poppins,system-ui,sans-serif'
    ].join(';');

    toast.innerHTML =
      '<div style="display:flex;align-items:flex-start;gap:12px;">' +
      '  <div style="width:36px;height:36px;border-radius:10px;background:#10b981;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:18px;flex-shrink:0;">&#10003;</div>' +
      '  <div style="flex:1;min-width:0;">' +
      '    <div style="font-weight:800;font-size:13.8px;color:#fff;margin-bottom:3px;">' + title + '</div>' +
      '    <div style="font-size:12px;color:#cbd5e1;line-height:1.45;">' + desc + '</div>' +
      '    <div style="margin-top:9px;display:flex;gap:8px;flex-wrap:wrap;">' +
      '      <button type="button" id="xg-dl-again-btn" style="border:none;background:#5b4bff;color:#fff;font-weight:700;font-size:11.6px;padding:6px 11px;border-radius:8px;cursor:pointer;">' + t.bannerBtn + '</button>' +
      '      <button type="button" id="xg-dl-guide-btn" style="border:1px solid rgba(255,255,255,0.22);background:transparent;color:#e2e8f0;font-weight:600;font-size:11.6px;padding:6px 10px;border-radius:8px;cursor:pointer;">' + guideBtnLabel + '</button>' +
      '    </div>' +
      '  </div>' +
      '  <button type="button" id="xg-dl-toast-close" aria-label="Close" style="border:none;background:transparent;color:#94a3b8;font-size:18px;line-height:1;padding:2px;cursor:pointer;">&times;</button>' +
      '</div>';

    document.body.appendChild(toast);
    var closeBtn = document.getElementById('xg-dl-toast-close');
    if (closeBtn) closeBtn.onclick = function () { toast.remove(); };
    var againBtn = document.getElementById('xg-dl-again-btn');
    if (againBtn) againBtn.onclick = function () { triggerDesktopShortcutDownload(); };
    var guideBtn = document.getElementById('xg-dl-guide-btn');
    if (guideBtn) guideBtn.onclick = function () { toast.remove(); openInstallModal(); };
    setTimeout(function () { if (toast.parentNode) toast.remove(); }, 9000);
  }

  function showYouInstalledNotice() {
    removeModal();
    var oldToast = document.getElementById(toastId);
    if (oldToast) oldToast.remove();

    var t = getTexts();
    var overlay = document.createElement('div');
    overlay.id = modalId;
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:99999',
      'background:rgba(15,23,42,0.68)', 'backdrop-filter:blur(5px)',
      'display:flex', 'align-items:center', 'justify-content:center', 'padding:16px',
      'font-family:Inter,Poppins,system-ui,sans-serif'
    ].join(';');

    overlay.innerHTML =
      '<div style="background:#fff;color:#0f172a;max-width:360px;width:100%;border-radius:20px;padding:24px 22px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.32);">' +
      '  <div style="width:62px;height:62px;border-radius:50%;background:#dcfce7;color:#16a34a;display:flex;align-items:center;justify-content:center;margin:0 auto 14px;font-size:28px;font-weight:900;">&#10003;</div>' +
      '  <div style="font-size:20px;font-weight:900;color:#0f172a;margin-bottom:6px;">' + t.youInstalledTitle + '</div>' +
      '  <p style="font-size:13.2px;color:#475569;line-height:1.55;margin:0 0 18px;">' + t.youInstalledMsg + '</p>' +
      '  <button type="button" id="xg-installed-ok" style="width:100%;border:none;background:linear-gradient(135deg,#10b981,#059669);color:#fff;font-weight:800;font-size:14px;padding:12px;border-radius:12px;cursor:pointer;">' + t.okBtn + '</button>' +
      (isStandalone() ? '' : '  <button type="button" id="xg-reinstall-btn" style="margin-top:10px;background:none;border:none;color:#64748b;font-size:12px;font-weight:600;cursor:pointer;text-decoration:underline;">' + t.reinstallLink + '</button>') +
      '</div>';

    document.body.appendChild(overlay);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) removeModal(); });
    var okBtn = document.getElementById('xg-installed-ok');
    if (okBtn) okBtn.onclick = removeModal;
    var reBtn = document.getElementById('xg-reinstall-btn');
    if (reBtn) {
      reBtn.onclick = function () {
        markInstalled(false);
        removeModal();
        openInstallModal();
      };
    }
  }

  function buildStepsList(items) {
    return (
      '<ol style="margin:0;padding-left:18px;font-size:13.2px;line-height:1.7;color:#334155;">' +
      items.map(function (it) { return '<li>' + it + '</li>'; }).join('') +
      '</ol>'
    );
  }

  function openInstallModal() {
    removeModal();
    lastModalOpen = true;

    var t = getTexts();
    var mobile = isMobileDevice();
    var ios = isIOS();
    var hasNativePrompt = !!deferredPrompt;
    var mobileUrl = getMobilePortalUrl();
    var stepsItems = mobile ? (ios ? t.iosSteps : t.androidSteps) : t.desktopSteps;
    var onMobilePortal = /mobile_portal\.html/i.test(window.location.pathname || '');

    var overlay = document.createElement('div');
    overlay.id = modalId;
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:99999',
      'background:rgba(15,23,42,0.72)', 'backdrop-filter:blur(6px)',
      'display:flex', 'align-items:center', 'justify-content:center', 'padding:16px',
      'font-family:Inter,Poppins,system-ui,sans-serif'
    ].join(';');

    var actionArea = '';
    if (isFileProtocol) {
      actionArea = '<div style="background:#fffbeb;color:#92400e;border:1px solid #fde68a;border-radius:12px;padding:11px 13px;font-size:12.6px;font-weight:700;margin-bottom:12px;line-height:1.5;">' + t.fileProtoMsg + '</div>';
    } else if (hasNativePrompt) {
      actionArea = '<button type="button" id="xg-modal-native-install" style="width:100%;border:none;background:linear-gradient(135deg,#5b4bff,#7c3aed,#2563eb);color:#fff;font-weight:800;padding:13px 16px;border-radius:12px;cursor:pointer;font-size:14.5px;box-shadow:0 8px 20px rgba(91,75,255,0.32);margin-bottom:12px;">' + t.nativeBtn + '</button>';
    } else if (!mobile) {
      actionArea =
        '<div style="background:#eef2ff;color:#312e81;border:1px solid #c7d2fe;border-radius:12px;padding:11px 13px;font-size:12.6px;font-weight:600;margin-bottom:10px;line-height:1.5;">' + t.guideNote + '</div>' +
        '<button type="button" id="xg-modal-desktop-dl" style="width:100%;border:1.5px solid #5b4bff;background:#f5f3ff;color:#4338ca;font-weight:800;padding:11px 14px;border-radius:12px;cursor:pointer;font-size:13.2px;margin-bottom:10px;">' + t.desktopDlBtn + '</button>' +
        '<div id="xg-dl-done-msg" style="display:none;background:#dcfce7;color:#166534;border:1px solid #86efac;border-radius:10px;padding:9px 12px;font-size:12.2px;font-weight:700;margin-bottom:10px;line-height:1.45;">' + t.desktopDlDone + '</div>';
    } else {
      actionArea = '<div style="background:#eef2ff;color:#312e81;border:1px solid #c7d2fe;border-radius:12px;padding:10px 12px;font-size:12.6px;font-weight:600;margin-bottom:12px;line-height:1.5;">' + t.guideNote + '</div>';
    }

    var extraActions = mobile
      ? (
        '<div style="display:flex;flex-wrap:wrap;gap:8px;">' +
        (onMobilePortal ? '' : '<a href="' + mobileUrl + '" style="flex:1;min-width:140px;text-align:center;text-decoration:none;background:#0f172a;color:#fff;font-weight:700;font-size:13px;padding:10px 12px;border-radius:10px;">' + t.openMobileBtn + '</a>') +
        '<button type="button" id="xg-copy-mobile-url" style="flex:1;min-width:140px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-weight:700;font-size:13px;padding:10px 12px;border-radius:10px;cursor:pointer;">' + t.copyBtn + '</button>' +
        '</div>' +
        '<div id="xg-copy-status" style="display:none;margin-top:8px;font-size:12px;color:#15803d;font-weight:700;text-align:center;">' + t.copiedMsg + '</div>'
      )
      : '';

    overlay.innerHTML =
      '<div style="background:#fff;color:#0f172a;max-width:420px;width:100%;border-radius:20px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.32);max-height:92vh;overflow-y:auto;">' +
      '  <div style="background:linear-gradient(135deg,#312e81,#5b4bff,#0284c7);color:#fff;padding:20px 20px 16px;display:flex;align-items:center;gap:14px;position:relative;">' +
      iconHtml(54, 14) +
      '    <div style="flex:1;min-width:0;">' +
      '      <div style="font-weight:800;font-size:16.5px;line-height:1.2;">' + t.modalTitle + '</div>' +
      '      <div style="font-size:12.2px;color:rgba(241,245,249,0.92);margin-top:3px;">' + t.modalSub + '</div>' +
      '    </div>' +
      '    <button type="button" id="xg-modal-close" aria-label="Close" style="background:rgba(255,255,255,0.18);border:none;color:#fff;width:32px;height:32px;border-radius:50%;font-size:20px;line-height:1;cursor:pointer;">&times;</button>' +
      '  </div>' +
      '  <div style="padding:18px 20px 20px;">' +
      actionArea +
      '    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:13px 14px;margin-bottom:14px;">' +
      buildStepsList(stepsItems) +
      '    </div>' +
      extraActions +
      '    <p style="margin:12px 0 0;font-size:11.5px;color:#64748b;text-align:center;line-height:1.45;">' + t.footerNote + '</p>' +
      '  </div>' +
      '</div>';

    document.body.appendChild(overlay);

    var closeBtn = document.getElementById('xg-modal-close');
    if (closeBtn) closeBtn.onclick = removeModal;
    overlay.addEventListener('click', function (e) { if (e.target === overlay) removeModal(); });

    var nativeBtn = document.getElementById('xg-modal-native-install');
    if (nativeBtn) nativeBtn.onclick = function () { window.installXogmaalApp(); };

    var desktopDlBtn = document.getElementById('xg-modal-desktop-dl');
    if (desktopDlBtn) {
      desktopDlBtn.onclick = function () {
        if (triggerDesktopShortcutDownload()) {
          var done = document.getElementById('xg-dl-done-msg');
          if (done) done.style.display = 'block';
        }
      };
    }

    var copyBtn = document.getElementById('xg-copy-mobile-url');
    if (copyBtn) {
      copyBtn.onclick = function () {
        var st = document.getElementById('xg-copy-status');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(mobileUrl).then(function () {
            if (st) st.style.display = 'block';
          }).catch(function () {
            window.prompt(t.copyBtn + ':', mobileUrl);
          });
        } else {
          window.prompt(t.copyBtn + ':', mobileUrl);
        }
      };
    }
  }

  function startAutoHideTimer() {
    clearAutoHideTimer();
    autoHideTimer = setTimeout(function () {
      removeBanner(true);
    }, AUTO_HIDE_MS);
  }

  function renderAutoBanner(forceUpdate) {
    if (isAppInstalled()) return;

    var existing = document.getElementById(bannerId);
    if (existing) {
      if (!forceUpdate) return;
      existing.remove();
    }

    var t = getTexts();
    var mobile = isMobileDevice();
    var wrap = document.createElement('div');
    wrap.id = bannerId;
    wrap.style.cssText = (mobile
      ? [
          'position:fixed', 'left:12px', 'right:12px', 'bottom:14px', 'z-index:99990',
          'background:#0f172a', 'color:#f8fafc', 'border:1px solid rgba(255,255,255,0.16)',
          'border-radius:16px', 'padding:12px 14px', 'box-shadow:0 16px 38px rgba(15,23,42,0.42)',
          'display:flex', 'align-items:center', 'gap:10px',
          'font-family:Inter,Poppins,system-ui,sans-serif',
          'opacity:0', 'transform:translateY(14px)', 'transition:opacity 0.35s ease, transform 0.35s ease'
        ]
      : [
          'position:fixed', 'right:18px', 'bottom:18px', 'z-index:99990',
          'background:#0f172a', 'color:#f8fafc', 'border:1px solid rgba(255,255,255,0.16)',
          'border-radius:16px', 'padding:12px 15px', 'box-shadow:0 16px 38px rgba(15,23,42,0.38)',
          'display:flex', 'align-items:center', 'gap:12px', 'max-width:380px',
          'font-family:Inter,Poppins,system-ui,sans-serif',
          'opacity:0', 'transform:translateY(14px)', 'transition:opacity 0.35s ease, transform 0.35s ease'
        ]).join(';');

    wrap.innerHTML =
      iconHtml(42, 11) +
      '<div style="flex:1;min-width:0;">' +
      '  <div style="font-weight:800;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + t.appTitle + '</div>' +
      '  <div style="font-size:11.6px;color:#cbd5e1;line-height:1.3;">' + t.bannerSub + '</div>' +
      '</div>' +
      '<button type="button" id="xogmaal-pwa-install-btn" style="border:none;background:linear-gradient(135deg,#5b4bff,#7c3aed);color:#fff;font-weight:800;font-size:12.6px;padding:9px 15px;border-radius:10px;cursor:pointer;white-space:nowrap;">' + t.bannerBtn + '</button>' +
      '<button type="button" id="xogmaal-pwa-dismiss-btn" aria-label="' + t.laterBtn + '" style="border:none;background:transparent;color:#94a3b8;font-size:18px;line-height:1;padding:4px;cursor:pointer;">&times;</button>';

    document.body.appendChild(wrap);

    requestAnimationFrame(function () {
      wrap.style.opacity = '1';
      wrap.style.transform = 'translateY(0)';
    });

    wrap.addEventListener('mouseenter', clearAutoHideTimer);
    wrap.addEventListener('mouseleave', startAutoHideTimer);
    wrap.addEventListener('touchstart', clearAutoHideTimer, { passive: true });

    document.getElementById('xogmaal-pwa-dismiss-btn').onclick = function () {
      removeBanner(true);
    };
    document.getElementById('xogmaal-pwa-install-btn').onclick = function () {
      removeBanner(false);
      window.installXogmaalApp();
    };

    // Show briefly on entry, then automatically disappear
    startAutoHideTimer();
  }

  function syncInstallButtons() {
    var t = getTexts();
    var installed = isAppInstalled();
    document.querySelectorAll('.xg-install-trigger').forEach(function (btn) {
      var labelSpan = btn.querySelector('.xg-install-label');
      var iconEl = btn.querySelector('i');
      if (installed) {
        if (labelSpan) labelSpan.textContent = t.navInstalled;
        if (iconEl) iconEl.className = 'fas fa-check-circle';
        btn.style.borderColor = '#10b981';
        btn.style.color = '#059669';
        btn.title = t.youInstalledTitle;
      } else {
        if (labelSpan) labelSpan.textContent = t.navInstall;
        if (iconEl) iconEl.className = 'fas fa-download';
        btn.style.borderColor = '';
        btn.style.color = '';
        btn.title = t.modalTitle;
      }
    });
  }

  window.isXogmaalMobileDevice = isMobileDevice;
  window.isXogmaalAppInstalled = isAppInstalled;
  window.syncXogmaalInstallButtons = syncInstallButtons;
  window.openXogmaalInstallModal = openInstallModal;
  window.refreshXogmaalInstallLang = function () {
    syncInstallButtons();
    if (document.getElementById(bannerId)) {
      renderAutoBanner(true);
    }
    if (lastModalOpen && document.getElementById(modalId)) {
      openInstallModal();
    }
  };

  window.installXogmaalApp = async function () {
    applyDeviceManifest();
    // If already installed, clearly tell the user "You installed!"
    if (isAppInstalled()) {
      showYouInstalledNotice();
      return true;
    }

    var evt = deferredPrompt || window.__xgDeferredPrompt || null;
    if (evt) {
      try {
        // Must be called synchronously inside the user click gesture (no prior await)
        var promptPromise = evt.prompt();
        if (promptPromise && typeof promptPromise.then === 'function') {
          await promptPromise;
        }
        var choice = await evt.userChoice;
        deferredPrompt = null;
        window.__xgDeferredPrompt = null;
        if (choice && choice.outcome === 'accepted') {
          markInstalled(true);
          removeBanner(false);
          removeModal();
          showYouInstalledNotice();
          return true;
        }
        return false;
      } catch (e) {
        deferredPrompt = null;
        window.__xgDeferredPrompt = null;
      }
    }

    // Direct automatic download on Desktop when native PWA prompt is unavailable
    if (!isMobileDevice() && !isFileProtocol) {
      if (triggerDesktopShortcutDownload()) {
        removeBanner(false);
        removeModal();
        showDirectDownloadNotice();
        return true;
      }
    }

    openInstallModal();
    return false;
  };

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    applyDeviceManifest();
    deferredPrompt = e;
    window.__xgDeferredPrompt = e;
    resolvePromptWaiters(e);
    // Browser firing beforeinstallprompt proves the app is NOT currently installed
    if (!isStandalone()) {
      markInstalled(false);
    }
    if (document.body) {
      renderAutoBanner(true);
      if (lastModalOpen && document.getElementById(modalId)) {
        openInstallModal();
      }
    }
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    markInstalled(true);
    removeBanner(false);
    removeModal();
    showYouInstalledNotice();
  });

  // Check Chromium getInstalledRelatedApps if supported
  if (navigator.getInstalledRelatedApps) {
    navigator.getInstalledRelatedApps().then(function (apps) {
      if (Array.isArray(apps) && apps.length > 0) {
        markInstalled(true);
        removeBanner(false);
      }
    }).catch(function () {});
  }

  // On website entry: briefly show Install banner, then auto-hide after 7s
  var onReady = function () {
    syncInstallButtons();
    if (!isAppInstalled()) {
      setTimeout(function () {
        if (!isAppInstalled()) {
          renderAutoBanner(false);
        }
      }, 500);
    }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady);
  } else {
    onReady();
  }
})();
