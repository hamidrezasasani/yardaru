(() => {
  'use strict';

  const STORAGE_KEY = 'yardaru.pills.v4';
  const BACKUP_META_KEY = 'yardaru.backup.meta';
  const NOTIF_KEY = 'yardaru.notif.enabled';
  const $ = id => document.getElementById(id);
  const lists = {
    morning: $('list-morning'),
    noon: $('list-noon'),
    evening: $('list-evening')
  };

  const fallbackImage = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"%3E%3Crect width="64" height="64" rx="12" fill="%23e4f0ec"/%3E%3Cpath d="M19 39a10 10 0 0 1 0-14l6-6a10 10 0 0 1 14 14l-6 6a10 10 0 0 1-14 0Z" fill="none" stroke="%23167c68" stroke-width="5"/%3E%3Cpath d="m25 25 14 14" stroke="%23167c68" stroke-width="5"/%3E%3C/svg%3E';

  const pad = n => String(n).padStart(2, '0');

  function dateKey(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function today() {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    return d;
  }

  function nowTimeStr() {
    const d = new Date();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function toJalaliKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date(y, m - 1, d, 12));
    const get = t => parts.find(x => x.type === t)?.value;
    return `${get('year')}/${get('month')}/${get('day')}`;
  }

  function fromJalaliInput(value) {
    if (!value.trim()) return '';
    const s = value.trim()
      .replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
      .replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
      .replace(/-/g, '/');
    const a = s.split('/').map(Number);
    if (a.length !== 3 || a.some(n => !Number.isInteger(n)) ||
        a[0] < 1300 || a[0] > 1500 || a[1] < 1 || a[1] > 12 || a[2] < 1 || a[2] > 31) {
      throw Error('تاریخ پایان را به شکل سال/ماه/روز شمسی وارد کنید.');
    }
    const approx = new Date(a[0] + 621, a[1] - 1, a[2], 12);
    for (let offset = -100; offset <= 100; offset++) {
      const d = new Date(approx);
      d.setDate(d.getDate() + offset);
      const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
        year: 'numeric', month: 'numeric', day: 'numeric'
      }).formatToParts(d);
      const v = t => Number(parts.find(p => p.type === t)?.value);
      if (v('year') === a[0] && v('month') === a[1] && v('day') === a[2]) {
        return dateKey(d);
      }
    }
    throw Error('تاریخ شمسی واردشده معتبر نیست.');
  }

  /* ---------- Data migration & load/save ---------- */
  function normalizePill(p) {
    if (!p || !p.id || typeof p.name !== 'string' || !lists[p.time]) return null;
    // Migrate old takenDates (array) → takenTimes (object: dateKey → "HH:MM")
    let takenTimes = {};
    if (p.takenTimes && typeof p.takenTimes === 'object' && !Array.isArray(p.takenTimes)) {
      takenTimes = { ...p.takenTimes };
    } else if (Array.isArray(p.takenDates)) {
      p.takenDates.forEach(k => { takenTimes[k] = '—'; });
    } else if (p.taken) {
      takenTimes[dateKey(today())] = '—';
    }
    return {
      id: p.id,
      name: p.name,
      time: p.time,
      note: p.note || '',
      endDate: p.endDate || '',
      image: p.image || fallbackImage,
      takenTimes
    };
  }

  function load() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) raw = localStorage.getItem('yardaru.pills.v3');
      if (!raw) raw = localStorage.getItem('yardaru.pills.v2');
      const arr = JSON.parse(raw || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.map(normalizePill).filter(Boolean);
    } catch (e) {
      console.warn('خواندن اطلاعات دارو ناموفق بود', e);
      return [];
    }
  }

  let pills = load();
  let selectedDate = today();
  let editingId = null;
  let dirHandle = null; // File System Access API directory handle

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pills));
      // also keep a lightweight last-save timestamp
      localStorage.setItem(BACKUP_META_KEY, JSON.stringify({
        ...(JSON.parse(localStorage.getItem(BACKUP_META_KEY) || '{}')),
        lastSave: Date.now()
      }));
      return true;
    } catch (e) {
      alert('ذخیره اطلاعات ناموفق بود. احتمالاً فضای ذخیره‌سازی تصاویر کافی نیست.');
      return false;
    }
  }

  function isActive(p, key) {
    return !p.endDate || key < p.endDate;
  }

  function isTaken(p, key) {
    return Object.prototype.hasOwnProperty.call(p.takenTimes, key);
  }

  function getTakenTime(p, key) {
    return p.takenTimes[key] || '';
  }

  function isPastDay(key) {
    return key < dateKey(today());
  }

  /* ---------- Render ---------- */
  function render() {
    const key = dateKey(selectedDate);
    const past = isPastDay(key);

    Object.values(lists).forEach(el => el.replaceChildren());

    Object.entries(lists).forEach(([time, el]) => {
      const group = pills.filter(p => p.time === time && isActive(p, key));
      if (!group.length) {
        const empty = document.createElement('p');
        empty.className = 'empty';
        empty.textContent = 'دارویی برای این زمان ثبت نشده است.';
        el.append(empty);
      }
    });

    pills.filter(p => isActive(p, key)).forEach(p => {
      const taken = isTaken(p, key);
      const item = document.createElement('div');
      item.className = `pill-item${taken ? ' taken' : ''}${past ? ' history' : ''}`;
      item.setAttribute('aria-pressed', String(taken));
      item.setAttribute('aria-label', `${p.name}، ${taken ? 'مصرف شده' : 'ثبت مصرف'}`);

      const wrap = document.createElement('div');
      wrap.className = 'pill-thumb-wrap';

      const img = document.createElement('img');
      img.className = 'pill-thumb';
      img.src = p.image || fallbackImage;
      img.alt = p.name;
      img.onerror = () => { img.src = fallbackImage; };

      img.addEventListener('click', e => {
        e.stopPropagation();
        toggleTaken(p.id);
      });
      img.title = taken ? 'لغو ثبت مصرف' : 'ثبت مصرف با کلیک';
      img.style.cursor = 'pointer';

      wrap.append(img);

      const info = document.createElement('div');
      info.className = 'pill-info';

      const name = document.createElement('span');
      name.className = 'pill-name';
      name.textContent = p.name;
      info.append(name);

      if (p.note) {
        const note = document.createElement('span');
        note.className = 'pill-note';
        note.textContent = p.note;
        info.append(note);
      }

      const meta = document.createElement('div');
      meta.className = 'taken-meta';

      const check = document.createElement('span');
      check.className = 'taken-check';
      check.textContent = taken ? '✓' : '';
      meta.append(check);

      if (taken) {
        const t = getTakenTime(p, key);
        if (t && t !== '—') {
          const timeEl = document.createElement('span');
          timeEl.className = 'taken-time';
          timeEl.textContent = t;
          meta.append(timeEl);
        }
      }

      info.append(meta);
      item.append(wrap, info);
      lists[p.time].append(item);
    });

    const active = pills.filter(p => isActive(p, key));
    const done = active.filter(p => isTaken(p, key)).length;
    const total = active.length;
    $('progress-text').textContent =
      `${done.toLocaleString('fa-IR')} از ${total.toLocaleString('fa-IR')} مصرف شده`;
    $('progress-bar').style.width = total ? `${(done / total) * 100}%` : '0%';

    $('jalali-date').textContent = new Intl.DateTimeFormat('fa-IR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    }).format(selectedDate);

    const todayKey = dateKey(today());
    if (key === todayKey) {
      $('day-label').textContent = 'امروز';
    } else if (key < todayKey) {
      $('day-label').textContent = 'تاریخچه مصرف';
    } else {
      $('day-label').textContent = 'روز آینده';
    }
    $('next-day').disabled = key >= todayKey;
  }

  function toggleTaken(id) {
    const key = dateKey(selectedDate);
    const pill = pills.find(p => p.id === id);
    if (!pill) return;

    // برای روزهای گذشته قبل از تغییر اخطار بده
    if (isPastDay(key)) {
      const taken = isTaken(pill, key);
      const action = taken ? 'لغو ثبت مصرف' : 'ثبت مصرف';
      const jalali = toJalaliKey(key);
      const ok = confirm(
        `این تاریخ مربوط به گذشته است (${jalali}).\n` +
        `آیا از «${action}» داروی «${pill.name}» مطمئن هستید؟`
      );
      if (!ok) return;
    }

    pills = pills.map(p => {
      if (p.id !== id) return p;
      const times = { ...p.takenTimes };
      if (Object.prototype.hasOwnProperty.call(times, key)) {
        delete times[key];
      } else {
        times[key] = nowTimeStr();
      }
      return { ...p, takenTimes: times };
    });
    if (save()) render();
  }

  /* ---------- Settings list ---------- */
  function renderSettings() {
    const root = $('settings-list');
    root.replaceChildren();
    if (!pills.length) {
      const e = document.createElement('p');
      e.className = 'empty';
      e.textContent = 'هنوز دارویی ثبت نشده است.';
      root.append(e);
      return;
    }
    pills.forEach(p => {
      const row = document.createElement('article');
      row.className = 'setting-item';
      const info = document.createElement('div');
      info.className = 'pill-info';
      const name = document.createElement('strong');
      name.textContent = p.name;
      const detail = document.createElement('small');
      const timeLabel = { morning: 'صبح', noon: 'ظهر', evening: 'شب' }[p.time];
      detail.textContent = `${timeLabel}${p.endDate ? ' · پایان: ' + toJalaliKey(p.endDate) : ' · بدون تاریخ پایان'}`;
      info.append(name, detail);
      const actions = document.createElement('div');
      actions.className = 'setting-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'small-btn';
      edit.textContent = 'ویرایش';
      edit.onclick = () => openEdit(p.id);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'small-btn delete';
      del.textContent = 'حذف';
      del.onclick = () => deletePill(p.id);
      actions.append(edit, del);
      row.append(info, actions);
      root.append(row);
    });
  }

  function openSettings() {
    $('settings-modal').hidden = false;
    renderSettings();
    updateBackupStatus();
    updateNotifStatus();
  }

  function closeSettings() {
    $('settings-modal').hidden = true;
  }

  function openForm() {
    $('pill-form').reset();
    editingId = null;
    $('modal-title').textContent = 'ثبت دارو';
    $('form-error').textContent = '';
    $('pill-modal').hidden = false;
    $('pill-name').focus();
  }

  function openEdit(id) {
    const p = pills.find(x => x.id === id);
    if (!p) return;
    editingId = id;
    $('pill-name').value = p.name;
    $('pill-time').value = p.time;
    $('pill-note').value = p.note || '';
    $('pill-end').value = p.endDate ? toJalaliKey(p.endDate) : '';
    $('pill-image').value = '';
    $('modal-title').textContent = 'ویرایش دارو';
    $('form-error').textContent = '';
    $('pill-modal').hidden = false;
    $('pill-name').focus();
  }

  function closeForm() {
    $('pill-modal').hidden = true;
    $('pill-form').reset();
    editingId = null;
  }

  function deletePill(id) {
    const p = pills.find(x => x.id === id);
    if (!p || !confirm(`داروی «${p.name}» و تاریخچه ثبت مصرف آن حذف شود؟`)) return;
    pills = pills.filter(x => x.id !== id);
    if (save()) {
      render();
      renderSettings();
    }
  }

  function readImage(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        resolve(null);
        return;
      }
      if (!file.type.startsWith('image/')) return reject(Error('فقط فایل تصویری مجاز است.'));
      if (file.size > 2 * 1024 * 1024) return reject(Error('حجم تصویر باید کمتر از ۲ مگابایت باشد.'));
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(Error('خواندن تصویر ناموفق بود.'));
      r.readAsDataURL(file);
    });
  }

  /* ---------- Backup: manual ---------- */
  function downloadBackup() {
    const payload = {
      version: 4,
      exportedAt: new Date().toISOString(),
      pills
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yardaru-backup-${dateKey(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    $('backup-status').textContent = 'پشتیبان دستی دانلود شد.';
  }

  function restoreFromFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const arr = Array.isArray(data) ? data : (data.pills || []);
        if (!Array.isArray(arr)) throw Error('فرمت فایل نامعتبر است.');
        const normalized = arr.map(normalizePill).filter(Boolean);
        if (!confirm(`بازیابی ${normalized.length.toLocaleString('fa-IR')} دارو. اطلاعات فعلی جایگزین می‌شود. ادامه؟`)) return;
        pills = normalized;
        if (save()) {
          render();
          renderSettings();
          $('backup-status').textContent = 'بازیابی با موفقیت انجام شد.';
        }
      } catch (e) {
        alert('خواندن فایل پشتیبان ناموفق بود: ' + (e.message || e));
      }
    };
    reader.readAsText(file);
  }

  /* ---------- Backup: automatic weekly (File System Access API) ---------- */
  async function chooseBackupFolder() {
    if (!window.showDirectoryPicker) {
      alert('مرورگر شما از انتخاب پوشه پشتیبانی نمی‌کند. از Chrome یا Edge استفاده کنید.');
      return;
    }
    try {
      dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      // store a flag; actual handle can't be serialized easily, so we re-request permission each session
      const meta = JSON.parse(localStorage.getItem(BACKUP_META_KEY) || '{}');
      meta.folderChosen = true;
      meta.folderName = dirHandle.name;
      localStorage.setItem(BACKUP_META_KEY, JSON.stringify(meta));
      await writeAutoBackup();
      updateBackupStatus();
    } catch (e) {
      if (e.name !== 'AbortError') {
        console.warn(e);
        alert('انتخاب پوشه ناموفق بود.');
      }
    }
  }

  async function writeAutoBackup() {
    if (!dirHandle) return false;
    try {
      // verify permission
      const opts = { mode: 'readwrite' };
      if ((await dirHandle.queryPermission(opts)) !== 'granted') {
        if ((await dirHandle.requestPermission(opts)) !== 'granted') return false;
      }
      const fileHandle = await dirHandle.getFileHandle('yardaru-backup.json', { create: true });
      const writable = await fileHandle.createWritable();
      const payload = {
        version: 4,
        exportedAt: new Date().toISOString(),
        type: 'auto-weekly',
        pills
      };
      await writable.write(JSON.stringify(payload, null, 2));
      await writable.close();
      const meta = JSON.parse(localStorage.getItem(BACKUP_META_KEY) || '{}');
      meta.lastAutoBackup = Date.now();
      meta.folderName = dirHandle.name;
      localStorage.setItem(BACKUP_META_KEY, JSON.stringify(meta));
      return true;
    } catch (e) {
      console.warn('پشتیبان خودکار ناموفق', e);
      return false;
    }
  }

  async function maybeAutoBackup() {
    const meta = JSON.parse(localStorage.getItem(BACKUP_META_KEY) || '{}');
    if (!meta.folderChosen) return;
    const weekMs = 7 * 24 * 60 * 60 * 1000;
    if (meta.lastAutoBackup && (Date.now() - meta.lastAutoBackup) < weekMs) return;
    // try to write if we already have a handle this session
    if (dirHandle) {
      const ok = await writeAutoBackup();
      if (ok) updateBackupStatus();
    }
  }

  function updateBackupStatus() {
    const el = $('backup-status');
    if (!el) return;
    const meta = JSON.parse(localStorage.getItem(BACKUP_META_KEY) || '{}');
    const parts = [];
    if (meta.folderName) parts.push(`پوشه: ${meta.folderName}`);
    if (meta.lastAutoBackup) {
      const d = new Date(meta.lastAutoBackup);
      parts.push(`آخرین پشتیبان خودکار: ${d.toLocaleDateString('fa-IR')} ${d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}`);
    } else if (meta.folderChosen) {
      parts.push('پوشه انتخاب شده؛ پشتیبان بعدی در اولین فرصت هفتگی نوشته می‌شود.');
    }
    el.textContent = parts.join(' · ') || '';
  }

  /* ---------- Notifications ---------- */
  function updateNotifStatus() {
    const el = $('notif-status');
    if (!el) return;
    if (!('Notification' in window)) {
      el.textContent = 'مرورگر از اعلان پشتیبانی نمی‌کند.';
      return;
    }
    const enabled = localStorage.getItem(NOTIF_KEY) === '1';
    if (Notification.permission === 'granted' && enabled) {
      el.textContent = 'اعلان‌ها فعال هستند.';
    } else if (Notification.permission === 'denied') {
      el.textContent = 'اجازه اعلان رد شده است. از تنظیمات مرورگر فعال کنید.';
    } else {
      el.textContent = 'اعلان‌ها هنوز فعال نشده‌اند.';
    }
  }

  async function enableNotifications() {
    if (!('Notification' in window)) {
      alert('مرورگر شما از اعلان پشتیبانی نمی‌کند.');
      return;
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }
    if (perm === 'granted') {
      localStorage.setItem(NOTIF_KEY, '1');
      updateNotifStatus();
      checkAndNotify();
      alert('اعلان‌ها فعال شد.');
    } else {
      localStorage.setItem(NOTIF_KEY, '0');
      updateNotifStatus();
      alert('اجازه اعلان داده نشد.');
    }
  }

  function checkAndNotify() {
    if (localStorage.getItem(NOTIF_KEY) !== '1') return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;

    const key = dateKey(today());
    const hour = new Date().getHours();
    // rough windows: morning < 11, noon 11-16, evening >= 16
    const slots = [];
    if (hour < 11) slots.push('morning');
    else if (hour < 16) slots.push('noon');
    else slots.push('evening');

    const pending = pills.filter(p =>
      isActive(p, key) &&
      slots.includes(p.time) &&
      !isTaken(p, key)
    );

    if (!pending.length) return;

    // avoid spamming: only once per slot per day
    const notifMetaKey = 'yardaru.notif.last';
    const last = JSON.parse(localStorage.getItem(notifMetaKey) || '{}');
    const slotKey = slots[0] + '-' + key;
    if (last[slotKey]) return;
    last[slotKey] = Date.now();
    localStorage.setItem(notifMetaKey, JSON.stringify(last));

    const names = pending.map(p => p.name).join('، ');
    try {
      new Notification('یار دارو – یادآور مصرف', {
        body: `داروهای باقی‌مانده: ${names}`,
        icon: './icon.svg',
        tag: 'yardaru-reminder',
        dir: 'rtl',
        lang: 'fa'
      });
    } catch (e) {
      console.warn('نمایش اعلان ناموفق', e);
    }
  }

  /* ---------- Event bindings ---------- */
  $('prev-day').onclick = () => {
    selectedDate.setDate(selectedDate.getDate() - 1);
    render();
  };
  $('next-day').onclick = () => {
    if (dateKey(selectedDate) < dateKey(today())) {
      selectedDate.setDate(selectedDate.getDate() + 1);
      render();
    }
  };

  $('open-settings').onclick = openSettings;
  $('close-settings').onclick = closeSettings;
  $('open-add').onclick = openForm;
  $('close-pill').onclick = closeForm;

  $('settings-modal').addEventListener('click', e => {
    if (e.target === $('settings-modal')) closeSettings();
  });
  $('pill-modal').addEventListener('click', e => {
    if (e.target === $('pill-modal')) closeForm();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeForm();
      closeSettings();
    }
  });

  $('pill-form').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('pill-name').value.trim();
    const time = $('pill-time').value;
    const note = $('pill-note').value.trim();
    if (!name) {
      $('form-error').textContent = 'نام دارو را وارد کنید.';
      return;
    }
    try {
      const endDate = fromJalaliInput($('pill-end').value);
      const image = await readImage($('pill-image').files[0]);
      if (editingId) {
        pills = pills.map(p =>
          p.id === editingId
            ? { ...p, name, time, note, endDate, image: image || p.image }
            : p
        );
      } else {
        pills.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name,
          time,
          note,
          endDate,
          image: image || fallbackImage,
          takenTimes: {}
        });
      }
      if (save()) {
        render();
        renderSettings();
        closeForm();
      }
    } catch (err) {
      $('form-error').textContent = err.message || 'ذخیره دارو ناموفق بود.';
    }
  });

  // Backup buttons
  $('btn-backup-manual').onclick = downloadBackup;
  $('btn-restore').onclick = () => $('restore-file').click();
  $('restore-file').onchange = e => {
    const f = e.target.files[0];
    if (f) restoreFromFile(f);
    e.target.value = '';
  };
  $('btn-choose-folder').onclick = chooseBackupFolder;
  $('btn-enable-notif').onclick = enableNotifications;

  // Init
  render();
  updateBackupStatus();
  updateNotifStatus();
  maybeAutoBackup();
  // check notifications a few seconds after load
  setTimeout(checkAndNotify, 2500);
  // also when tab becomes visible
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkAndNotify();
      maybeAutoBackup();
    }
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(err =>
        console.warn('ثبت حالت آفلاین ناموفق بود:', err)
      );
    });
  }
})();
