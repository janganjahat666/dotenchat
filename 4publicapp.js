let token = localStorage.getItem('token');
let currentUser = null;
let currentChatId = null;
let socket = null;

const authScreen = document.getElementById('auth-screen');
const chatScreen = document.getElementById('chat-screen');

async function register() {
  const name = document.getElementById('reg-name').value;
  const email = document.getElementById('reg-email').value;
  const password = document.getElementById('reg-password').value;

  const res = await fetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password })
  });
  const data = await res.json();
  alert(data.message || 'Registrasi berhasil, silakan login');
  showTab(0);
}

async function login() {
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;

  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json();

  if (res.ok) {
    token = data.token;
    currentUser = data.user;
    localStorage.setItem('token', token);
    authScreen.classList.add('hidden');
    chatScreen.classList.remove('hidden');
    initSocket();
    loadContacts();
  } else {
    alert(data.message);
  }
}

function showTab(tab) {
  document.getElementById('login-form').classList.toggle('hidden', tab === 1);
  document.getElementById('register-form').classList.toggle('hidden', tab === 0);
}

// Socket & Chat Logic
function initSocket() {
  socket = io({ auth: { token } });

  socket.on('receive-message', (msg) => {
    if (msg.sender === currentChatId || msg.receiver === currentChatId) {
      renderMessage(msg);
    }
  });

  socket.on('message-sent', (msg) => {
    if (msg.receiver === currentChatId) renderMessage(msg);
  });

  socket.on('message-read', () => {
    // update centang biru (opsional)
  });

  socket.on('user-online', (id) => updateOnlineStatus(id, true));
  socket.on('user-offline', (id) => updateOnlineStatus(id, false));
}

async function loadContacts() {
  const res = await fetch('/api/users', { headers: { Authorization: `Bearer ${token}` } });
  const users = await res.json();

  const container = document.getElementById('contacts-list');
  container.innerHTML = users.map(user => `
    <div onclick="openChat('${user._id}', '${user.name}')" 
         class="px-4 py-3 hover:bg-gray-700 flex items-center gap-3 cursor-pointer border-b border-gray-700">
      <div class="w-10 h-10 bg-emerald-400 rounded-2xl flex items-center justify-center text-xl">👤</div>
      <div class="flex-1">
        <div class="font-medium">${user.name}</div>
        <div class="text-xs text-gray-400">${user.email}</div>
      </div>
      <div id="status-${user._id}" class="w-3 h-3 bg-gray-400 rounded-full"></div>
    </div>
  `).join('');
}

async function openChat(receiverId, name) {
  currentChatId = receiverId;
  document.getElementById('chat-name').textContent = name;
  document.getElementById('chat-status').textContent = 'online';

  const res = await fetch(`/api/messages/${receiverId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const messages = await res.json();

  const msgContainer = document.getElementById('messages');
  msgContainer.innerHTML = '';
  messages.forEach(msg => renderMessage(msg));
  msgContainer.scrollTop = msgContainer.scrollHeight;
}

function renderMessage(msg) {
  const isMe = msg.sender === currentUser.id;
  const container = document.getElementById('messages');
  const div = document.createElement('div');
  div.className = `message flex ${isMe ? 'justify-end' : 'justify-start'}`;
  div.innerHTML = `
    <div class="${isMe ? 'sent' : 'received'} px-5 py-3 text-sm">
      ${msg.text}
      <div class="text-[10px] opacity-70 text-right mt-1">
        ${new Date(msg.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
        ${isMe ? (msg.isRead ? '✓✓' : '✓') : ''}
      </div>
    </div>
  `;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function sendMessage() {
  const input = document.getElementById('message-input');
  const text = input.value.trim();
  if (!text || !currentChatId) return;

  socket.emit('send-message', { receiverId: currentChatId, text });
  input.value = '';
}

// Helper online status
function updateOnlineStatus(userId, isOnline) {
  const dot = document.getElementById(`status-${userId}`);
  if (dot) dot.className = `w-3 h-3 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-gray-400'}`;
}

// Auto login kalau sudah punya token
if (token) {
  // Validasi token di sini (bisa ditambah fetch user profile)
  authScreen.classList.add('hidden');
  chatScreen.classList.remove('hidden');
  initSocket();
  loadContacts();
}