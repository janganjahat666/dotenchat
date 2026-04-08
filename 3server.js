const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('✅ MongoDB Connected'))
  .catch(err => console.error(err));

// ====================== MODELS ======================
const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true }
});
const User = mongoose.model('User', userSchema);

const messageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  receiver: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  text: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  isRead: { type: Boolean, default: false }
});
const Message = mongoose.model('Message', messageSchema);

// ====================== MIDDLEWARE ======================
const authenticateToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Token diperlukan' });

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ message: 'Token tidak valid' });
    req.user = user;
    next();
  });
};

// ====================== ROUTES ======================
app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: 'Email tidak valid' });
  }

  const existingUser = await User.findOne({ email });
  if (existingUser) return res.status(400).json({ message: 'Email sudah terdaftar' });

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = new User({ name, email, password: hashedPassword });
  await user.save();

  res.status(201).json({ message: 'Registrasi berhasil' });
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: 'Email atau password salah' });
  }

  const token = jwt.sign({ id: user._id, name: user.name, email: user.email }, process.env.JWT_SECRET, { expiresIn: '24h' });
  res.json({ token, user: { id: user._id, name: user.name, email: user.email } });
});

// Get all users (contacts) kecuali diri sendiri
app.get('/api/users', authenticateToken, async (req, res) => {
  const users = await User.find({ _id: { $ne: req.user.id } }).select('name email');
  res.json(users);
});

// Get chat history antara dua user
app.get('/api/messages/:receiverId', authenticateToken, async (req, res) => {
  const messages = await Message.find({
    $or: [
      { sender: req.user.id, receiver: req.params.receiverId },
      { sender: req.params.receiverId, receiver: req.user.id }
    ]
  }).sort({ timestamp: 1 });
  res.json(messages);
});

// ====================== SOCKET.IO ======================
const onlineUsers = new Map(); // userId -> socket.id

io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('Authentication error'));

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) return next(new Error('Invalid token'));
    socket.user = user;
    next();
  });
});

io.on('connection', (socket) => {
  const userId = socket.user.id;
  onlineUsers.set(userId, socket.id);
  io.emit('user-online', userId); // broadcast ke semua

  console.log(`🟢 ${socket.user.name} connected`);

  // Kirim pesan
  socket.on('send-message', async (data) => {
    const { receiverId, text } = data;
    const message = new Message({
      sender: userId,
      receiver: receiverId,
      text
    });
    await message.save();

    // Kirim ke pengirim (centang terkirim)
    socket.emit('message-sent', message);

    // Kirim ke penerima kalau online
    const receiverSocket = onlineUsers.get(receiverId);
    if (receiverSocket) {
      io.to(receiverSocket).emit('receive-message', message);
    }
  });

  // Tandai sudah dibaca
  socket.on('mark-as-read', async (messageId) => {
    await Message.findByIdAndUpdate(messageId, { isRead: true });
    io.emit('message-read', messageId);
  });

  socket.on('disconnect', () => {
    onlineUsers.delete(userId);
    io.emit('user-offline', userId);
    console.log(`🔴 ${socket.user.name} disconnected`);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 Server DOTEN berjalan di http://localhost:${PORT}`);
});