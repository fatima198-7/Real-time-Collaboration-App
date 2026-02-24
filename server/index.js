const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
app.use(cors());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
  },
});

const rooms = {};
const users = {};
const roomMessages = {};

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  // ---------------- JOIN ROOM ----------------
  socket.on("join-room", ({ roomId, username }) => {
    socket.join(roomId);

    users[socket.id] = {
      socketId: socket.id,
      username,
      roomId,
      status: "online",
    };

    if (!rooms[roomId]) rooms[roomId] = [];
    if (!roomMessages[roomId]) roomMessages[roomId] = [];

    rooms[roomId].push(users[socket.id]);

    // Send updated user list to all in room
    io.to(roomId).emit("room-users", rooms[roomId]);

    // Send chat history only to new user
    socket.emit("chat-history", roomMessages[roomId]);

    // Notify others a new user joined
    socket.to(roomId).emit("new-user-joined", users[socket.id]);
  });

  // ---------------- SEND MESSAGE ----------------
  socket.on("send-message", ({ roomId, message }) => {
    const user = users[socket.id];
    if (!user) return;

    const messageData = {
      sender: user.username,
      message,
      time: new Date(),
    };

    roomMessages[roomId].push(messageData);

    io.to(roomId).emit("receive-message", messageData);
  });

  // ---------------- WEBRTC SIGNALING ----------------
  socket.on("offer", ({ offer, to }) => {
    io.to(to).emit("offer", {
      offer,
      from: socket.id,
    });
  });

  socket.on("answer", ({ answer, to }) => {
    io.to(to).emit("answer", {
      answer,
      from: socket.id,
    });
  });

  socket.on("ice-candidate", ({ candidate, to }) => {
    io.to(to).emit("ice-candidate", {
      candidate,
      from: socket.id,
    });
  });

  // ---------------- CALL REQUEST ----------------
  socket.on("call-request", ({ to }) => {
    io.to(to).emit("incoming-call", {
      from: socket.id,
      username: users[socket.id]?.username,
    });
    // socket.on("call-request")
    users[socket.id].status = "busy";
    io.to(users[socket.id].roomId).emit(
      "room-users",
      rooms[users[socket.id].roomId],
    );
  });

  socket.on("call-accepted", ({ to }) => {
    io.to(to).emit("call-accepted", {
      from: socket.id,
    });
  });

  socket.on("call-rejected", ({ to }) => {
    io.to(to).emit("call-rejected", {
      from: socket.id,
    });
  });

  socket.on("end-call", ({ to }) => {
    io.to(to).emit("call-ended", {
      from: socket.id,
    });
    // socket.on("end-call")
    users[socket.id].status = "online";
    io.to(users[socket.id].roomId).emit(
      "room-users",
      rooms[users[socket.id].roomId],
    );
  });

  // ---------------- DISCONNECT ----------------
  socket.on("disconnect", () => {
    const user = users[socket.id];
    if (!user) return;

    const { roomId } = user;

    if (rooms[roomId]) {
      rooms[roomId] = rooms[roomId].filter((u) => u.socketId !== socket.id);
    }

    delete users[socket.id];

    io.to(roomId).emit("room-users", rooms[roomId] || []);
  });

  socket.on("status-update", ({ status }) => {
    if (users[socket.id]) {
      users[socket.id].status = status;
      io.to(users[socket.id].roomId).emit(
        "room-users",
        rooms[users[socket.id].roomId],
      );
    }
  });
});

server.listen(5000, () => console.log("Server running on port 5000"));
