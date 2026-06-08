let io;

function initRealtime(server) {
  const { Server } = require("socket.io");
  const { getSessionByToken } = require("./modules/auth");
  io = new Server(server, {
    cors: { origin: "*" }
  });

  io.use((socket, next) => {
    const session = getSessionByToken(socket.handshake.auth?.token);
    if (!session) return next(new Error("Authentication required"));
    socket.user = session.user;
    socket.authExpiresAt = session.expiresAt;
    next();
  });

  io.on("connection", (socket) => {
    const expiryTimer = setTimeout(() => socket.disconnect(true), Math.max(0, new Date(socket.authExpiresAt).getTime() - Date.now()));
    socket.on("disconnect", () => clearTimeout(expiryTimer));
    socket.emit("connected", { at: new Date().toISOString() });
  });

  return io;
}

function emit(event, payload) {
  if (io) io.emit(event, payload);
}

module.exports = {
  emit,
  initRealtime
};
