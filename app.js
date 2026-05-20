// OSManager — учебное мобильное веб-приложение
// Управление операционными системами (вариант 17)

(function () {
  'use strict';

  // ===== Хранилище =====
  const KEYS = {
    users: 'osmanager:users',
    session: 'osmanager:session',
    processes: 'osmanager:processes',
    services: 'osmanager:services',
    sysUsers: 'osmanager:sysusers',
    tasks: 'osmanager:tasks',
    logs: 'osmanager:logs',
    notes: 'osmanager:notes'
  };

  const load = (k, def) => {
    try { return JSON.parse(localStorage.getItem(k)) || def; }
    catch (e) { return def; }
  };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  // ===== Утилиты =====
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, ch => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'
    })[ch]);
  }

  function nowStr() {
    return new Intl.DateTimeFormat('ru-RU', {
      dateStyle: 'short', timeStyle: 'medium'
    }).format(new Date());
  }

  function logEvent(level, message) {
    const logs = load(KEYS.logs, []);
    logs.unshift({ id: Date.now(), level, message, time: nowStr() });
    save(KEYS.logs, logs.slice(0, 200));
    renderLogs();
  }

  // ===== Демо-данные =====
  function seedIfEmpty() {
    if (!load(KEYS.processes, null)) {
      save(KEYS.processes, [
        { pid: 1, name: 'systemd', cpu: 0.4, ram: 12 },
        { pid: 412, name: 'browser.exe', cpu: 18.5, ram: 540 },
        { pid: 1027, name: 'node.exe', cpu: 2.1, ram: 78 },
        { pid: 2008, name: 'explorer.exe', cpu: 1.2, ram: 120 }
      ]);
    }
    if (!load(KEYS.services, null)) {
      save(KEYS.services, [
        { name: 'WebServer', running: true },
        { name: 'Scheduler', running: true },
        { name: 'BackupAgent', running: false }
      ]);
    }
    if (!load(KEYS.sysUsers, null)) {
      save(KEYS.sysUsers, [
        { name: 'admin', role: 'admin' },
        { name: 'guest', role: 'user' }
      ]);
    }
    if (!load(KEYS.tasks, null)) {
      save(KEYS.tasks, [
        { id: 1, name: 'Резервное копирование', cron: 'ежедневно 02:00', active: true },
        { id: 2, name: 'Обновление антивируса', cron: 'ежедневно 06:00', active: true }
      ]);
    }
  }

  // ===== Авторизация =====
  let currentAuthTab = 'login';

  function showAuthMessage(text, ok) {
    const el = document.getElementById('authMessage');
    el.textContent = text || '';
    el.style.color = ok ? '#10b981' : '#f87171';
  }

  function bindAuthTabs() {
    document.querySelectorAll('[data-auth-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-auth-tab]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentAuthTab = btn.dataset.authTab;
        document.getElementById('authSubmit').textContent =
          currentAuthTab === 'login' ? 'Войти' : 'Зарегистрироваться';
        showAuthMessage('');
      });
    });
  }

  function handleAuth(e) {
    e.preventDefault();
    const user = document.getElementById('authUser').value.trim();
    const pass = document.getElementById('authPass').value;

    if (!user) { showAuthMessage('Введите имя пользователя'); return; }
    if (pass.length < 4) { showAuthMessage('Пароль должен содержать не менее 4 символов'); return; }

    const users = load(KEYS.users, {});

    if (currentAuthTab === 'register') {
      if (users[user]) { showAuthMessage('Пользователь уже существует'); return; }
      users[user] = pass;
      save(KEYS.users, users);
      save(KEYS.session, user);
      logEvent('INFO', 'Регистрация пользователя: ' + user);
      enterApp(user);
    } else {
      if (!users[user]) {
        // авто-создание для удобства демо
        users[user] = pass;
        save(KEYS.users, users);
      } else if (users[user] !== pass) {
        showAuthMessage('Неверный пароль'); return;
      }
      save(KEYS.session, user);
      logEvent('INFO', 'Вход пользователя: ' + user);
      enterApp(user);
    }
  }

  function enterApp(user) {
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('appScreen').classList.remove('hidden');
    document.getElementById('userBadge').textContent = user;
    document.getElementById('hostInfo').textContent = navigator.platform || 'локальный узел';
    renderAll();
    startMonitoring();
  }

  function logout() {
    localStorage.removeItem(KEYS.session);
    stopMonitoring();
    document.getElementById('appScreen').classList.add('hidden');
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('authForm').reset();
    showAuthMessage('');
  }

  // ===== Вкладки =====
  function bindTabs() {
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        document.querySelectorAll('.tab-content').forEach(c =>
          c.classList.toggle('active', c.dataset.tabContent === tab));
      });
    });
  }

  // ===== Дашборд / мониторинг =====
  let monitorTimer = null;
  let sessionStart = Date.now();

  function renderDashboard() {
    const ua = navigator.userAgent || '';
    let osName = 'Неизвестно';
    if (/Windows NT 10/i.test(ua)) osName = 'Windows 10/11';
    else if (/Windows/i.test(ua)) osName = 'Windows';
    else if (/Mac OS/i.test(ua)) osName = 'macOS';
    else if (/Android/i.test(ua)) osName = 'Android';
    else if (/Linux/i.test(ua)) osName = 'Linux';
    else if (/iPhone|iPad/i.test(ua)) osName = 'iOS';

    document.getElementById('osName').textContent = osName;
    document.getElementById('osPlatform').textContent = navigator.platform || '';
    document.getElementById('cpuCores').textContent = navigator.hardwareConcurrency || '—';

    // Имитация нагрузки CPU
    const cpuLoad = Math.round(10 + Math.random() * 60);
    document.getElementById('cpuLoad').textContent = cpuLoad;
    document.getElementById('cpuBar').style.width = cpuLoad + '%';

    // RAM (если доступно)
    if (performance && performance.memory) {
      const used = Math.round(performance.memory.usedJSHeapSize / 1048576);
      const total = Math.round(performance.memory.jsHeapSizeLimit / 1048576);
      document.getElementById('ramUsed').textContent = used;
      document.getElementById('ramTotal').textContent = total;
      document.getElementById('ramBar').style.width = Math.round(used / total * 100) + '%';
    } else {
      const total = 8192;
      const used = Math.round(2000 + Math.random() * 3000);
      document.getElementById('ramUsed').textContent = used;
      document.getElementById('ramTotal').textContent = total;
      document.getElementById('ramBar').style.width = Math.round(used / total * 100) + '%';
    }

    // Сеть
    const conn = navigator.connection || {};
    document.getElementById('netType').textContent = conn.effectiveType || (navigator.onLine ? 'online' : 'offline');
    document.getElementById('netStatus').textContent = 'Состояние: ' + (navigator.onLine ? 'подключено' : 'нет связи');

    // Батарея
    if (navigator.getBattery) {
      navigator.getBattery().then(b => {
        document.getElementById('batteryLevel').textContent = Math.round(b.level * 100);
        document.getElementById('batteryState').textContent = b.charging ? 'заряжается' : 'разряжается';
      });
    } else {
      document.getElementById('batteryLevel').textContent = '—';
      document.getElementById('batteryState').textContent = 'недоступно';
    }

    // Uptime сессии
    const sec = Math.floor((Date.now() - sessionStart) / 1000);
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    document.getElementById('uptime').textContent = `${h}ч ${m}м ${s}с`;
  }

  function startMonitoring() {
    sessionStart = Date.now();
    renderDashboard();
    monitorTimer = setInterval(renderDashboard, 2000);
  }
  function stopMonitoring() {
    if (monitorTimer) clearInterval(monitorTimer);
    monitorTimer = null;
  }

  // ===== Процессы =====
  function renderProcesses() {
    const list = load(KEYS.processes, []);
    const filter = (document.getElementById('procSearch').value || '').toLowerCase();
    const tbody = document.getElementById('processList');
    const rows = list
      .filter(p => !filter || p.name.toLowerCase().includes(filter))
      .map(p => `<tr>
        <td>${p.pid}</td>
        <td>${escapeHtml(p.name)}</td>
        <td>${p.cpu.toFixed(1)}</td>
        <td>${p.ram}</td>
        <td><button data-kill="${p.pid}">Завершить</button></td>
      </tr>`).join('');
    tbody.innerHTML = rows || '<tr><td colspan="5" class="empty">Нет процессов</td></tr>';
    tbody.querySelectorAll('[data-kill]').forEach(b => {
      b.addEventListener('click', () => killProcess(+b.dataset.kill));
    });
  }

  function killProcess(pid) {
    let list = load(KEYS.processes, []);
    const p = list.find(x => x.pid === pid);
    if (!p) return;
    if (p.pid === 1) { alert('Системный процесс нельзя завершить'); return; }
    list = list.filter(x => x.pid !== pid);
    save(KEYS.processes, list);
    logEvent('WARN', `Завершён процесс ${p.name} (PID ${pid})`);
    renderProcesses();
  }

  function addProcess() {
    const name = prompt('Имя нового процесса:');
    if (!name || !name.trim()) return;
    const list = load(KEYS.processes, []);
    const pid = Math.floor(1000 + Math.random() * 9000);
    list.push({ pid, name: name.trim(), cpu: +(Math.random() * 5).toFixed(1), ram: Math.floor(20 + Math.random() * 200) });
    save(KEYS.processes, list);
    logEvent('INFO', `Запущен процесс ${name} (PID ${pid})`);
    renderProcesses();
  }

  // ===== Службы =====
  function renderServices() {
    const list = load(KEYS.services, []);
    const ul = document.getElementById('serviceList');
    if (!list.length) { ul.innerHTML = '<li class="empty">Нет служб</li>'; return; }
    ul.innerHTML = list.map((s, i) => `
      <li>
        <div>
          <b>${escapeHtml(s.name)}</b>
          <span class="status ${s.running ? 'running' : 'stopped'}">${s.running ? 'работает' : 'остановлена'}</span>
        </div>
        <div class="item-actions">
          <button data-toggle="${i}" class="${s.running ? 'danger' : 'success'}">${s.running ? 'Стоп' : 'Старт'}</button>
          <button data-del-srv="${i}" class="danger">Удалить</button>
        </div>
      </li>`).join('');
    ul.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', () => toggleService(+b.dataset.toggle)));
    ul.querySelectorAll('[data-del-srv]').forEach(b => b.addEventListener('click', () => deleteService(+b.dataset.delSrv)));
  }

  function toggleService(i) {
    const list = load(KEYS.services, []);
    if (!list[i]) return;
    list[i].running = !list[i].running;
    save(KEYS.services, list);
    logEvent('INFO', `Служба ${list[i].name}: ${list[i].running ? 'запущена' : 'остановлена'}`);
    renderServices();
  }
  function deleteService(i) {
    const list = load(KEYS.services, []);
    if (!list[i]) return;
    const name = list[i].name;
    list.splice(i, 1);
    save(KEYS.services, list);
    logEvent('WARN', `Удалена служба ${name}`);
    renderServices();
  }
  function addService() {
    const input = document.getElementById('srvName');
    const name = input.value.trim();
    if (!name) { alert('Введите имя службы'); return; }
    const list = load(KEYS.services, []);
    if (list.some(s => s.name.toLowerCase() === name.toLowerCase())) {
      alert('Такая служба уже есть'); return;
    }
    list.push({ name, running: false });
    save(KEYS.services, list);
    input.value = '';
    logEvent('INFO', `Добавлена служба ${name}`);
    renderServices();
  }

  // ===== Пользователи системы =====
  function renderSysUsers() {
    const list = load(KEYS.sysUsers, []);
    const ul = document.getElementById('usersList');
    if (!list.length) { ul.innerHTML = '<li class="empty">Нет пользователей</li>'; return; }
    ul.innerHTML = list.map((u, i) => `
      <li>
        <div><b>${escapeHtml(u.name)}</b> <span class="meta">роль: ${escapeHtml(u.role)}</span></div>
        <div class="item-actions">
          <button data-del-usr="${i}" class="danger">Удалить</button>
        </div>
      </li>`).join('');
    ul.querySelectorAll('[data-del-usr]').forEach(b => b.addEventListener('click', () => deleteSysUser(+b.dataset.delUsr)));
  }
  function addSysUser() {
    const name = document.getElementById('newUserName').value.trim();
    const role = document.getElementById('newUserRole').value;
    if (!name) { alert('Введите логин'); return; }
    const list = load(KEYS.sysUsers, []);
    if (list.some(u => u.name === name)) { alert('Пользователь уже существует'); return; }
    list.push({ name, role });
    save(KEYS.sysUsers, list);
    document.getElementById('newUserName').value = '';
    logEvent('INFO', `Создан пользователь ${name} (${role})`);
    renderSysUsers();
  }
  function deleteSysUser(i) {
    const list = load(KEYS.sysUsers, []);
    if (!list[i]) return;
    const name = list[i].name;
    list.splice(i, 1);
    save(KEYS.sysUsers, list);
    logEvent('WARN', `Удалён пользователь ${name}`);
    renderSysUsers();
  }

  // ===== Задачи планировщика =====
  function renderTasks() {
    const list = load(KEYS.tasks, []);
    const ul = document.getElementById('tasksList');
    if (!list.length) { ul.innerHTML = '<li class="empty">Нет запланированных задач</li>'; return; }
    ul.innerHTML = list.map(t => `
      <li>
        <div>
          <b>${escapeHtml(t.name)}</b>
          <div class="meta">${escapeHtml(t.cron)} · ${t.active ? 'активна' : 'отключена'}</div>
        </div>
        <div class="item-actions">
          <button data-task-toggle="${t.id}">${t.active ? 'Откл.' : 'Вкл.'}</button>
          <button data-task-del="${t.id}" class="danger">Удалить</button>
        </div>
      </li>`).join('');
    ul.querySelectorAll('[data-task-toggle]').forEach(b =>
      b.addEventListener('click', () => toggleTask(+b.dataset.taskToggle)));
    ul.querySelectorAll('[data-task-del]').forEach(b =>
      b.addEventListener('click', () => deleteTask(+b.dataset.taskDel)));
  }
  function addTask() {
    const name = document.getElementById('taskName').value.trim();
    const cron = document.getElementById('taskCron').value.trim();
    if (!name || !cron) { alert('Заполните название и расписание'); return; }
    const list = load(KEYS.tasks, []);
    list.push({ id: Date.now(), name, cron, active: true });
    save(KEYS.tasks, list);
    document.getElementById('taskName').value = '';
    document.getElementById('taskCron').value = '';
    logEvent('INFO', `Запланирована задача: ${name} (${cron})`);
    renderTasks();
  }
  function toggleTask(id) {
    const list = load(KEYS.tasks, []);
    const t = list.find(x => x.id === id);
    if (!t) return;
    t.active = !t.active;
    save(KEYS.tasks, list);
    renderTasks();
  }
  function deleteTask(id) {
    let list = load(KEYS.tasks, []);
    const t = list.find(x => x.id === id);
    list = list.filter(x => x.id !== id);
    save(KEYS.tasks, list);
    if (t) logEvent('WARN', `Удалена задача: ${t.name}`);
    renderTasks();
  }

  // ===== Логи =====
  function renderLogs() {
    const list = load(KEYS.logs, []);
    const ul = document.getElementById('logsList');
    if (!ul) return;
    if (!list.length) { ul.innerHTML = '<li class="empty">Журнал пуст</li>'; return; }
    ul.innerHTML = list.map(l => `
      <li>
        <div><b>[${l.level}]</b> ${escapeHtml(l.message)}</div>
        <div class="meta">${escapeHtml(l.time)}</div>
      </li>`).join('');
  }
  function clearLogs() {
    if (!confirm('Очистить журнал событий?')) return;
    save(KEYS.logs, []);
    renderLogs();
  }
  function exportLogs() {
    const data = JSON.stringify(load(KEYS.logs, []), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'osmanager-logs.json'; a.click();
    URL.revokeObjectURL(url);
  }

  // ===== Заметки =====
  function renderNotes() {
    const list = load(KEYS.notes, []);
    const ul = document.getElementById('notesList');
    if (!list.length) { ul.innerHTML = '<li class="empty">Нет заметок. Добавьте комментарий администратора.</li>'; return; }
    ul.innerHTML = list.map(n => `
      <li>
        <div>
          <div>${escapeHtml(n.text)}</div>
          <div class="meta">${escapeHtml(n.author)} · ${escapeHtml(n.time)}</div>
        </div>
        <div class="item-actions">
          <button data-del-note="${n.id}" class="danger">Удалить</button>
        </div>
      </li>`).join('');
    ul.querySelectorAll('[data-del-note]').forEach(b =>
      b.addEventListener('click', () => deleteNote(+b.dataset.delNote)));
  }
  function addNote() {
    const ta = document.getElementById('noteText');
    const text = ta.value.trim();
    if (!text) { alert('Введите текст заметки'); return; }
    const list = load(KEYS.notes, []);
    const author = load(KEYS.session, 'guest');
    list.unshift({ id: Date.now(), text, author, time: nowStr() });
    save(KEYS.notes, list);
    ta.value = '';
    renderNotes();
  }
  function deleteNote(id) {
    let list = load(KEYS.notes, []);
    list = list.filter(n => n.id !== id);
    save(KEYS.notes, list);
    renderNotes();
  }

  // ===== Рендер всего =====
  function renderAll() {
    renderDashboard();
    renderProcesses();
    renderServices();
    renderSysUsers();
    renderTasks();
    renderLogs();
    renderNotes();
  }

  // ===== Инициализация =====
  document.addEventListener('DOMContentLoaded', () => {
    seedIfEmpty();
    bindAuthTabs();
    bindTabs();
    document.getElementById('authForm').addEventListener('submit', handleAuth);
    document.getElementById('logoutBtn').addEventListener('click', logout);
    document.getElementById('refreshDashboard').addEventListener('click', renderDashboard);
    document.getElementById('addProcessBtn').addEventListener('click', addProcess);
    document.getElementById('procSearch').addEventListener('input', renderProcesses);
    document.getElementById('addServiceBtn').addEventListener('click', addService);
    document.getElementById('addUserBtn').addEventListener('click', addSysUser);
    document.getElementById('addTaskBtn').addEventListener('click', addTask);
    document.getElementById('clearLogsBtn').addEventListener('click', clearLogs);
    document.getElementById('exportLogsBtn').addEventListener('click', exportLogs);
    document.getElementById('addNoteBtn').addEventListener('click', addNote);

    // Авто-вход, если есть сессия
    const sess = load(KEYS.session, null);
    if (sess) enterApp(sess);
  });
})();