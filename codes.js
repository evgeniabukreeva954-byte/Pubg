const crypto = require("crypto");

module.exports = function(secret) {
  function sign(payload) {
    return crypto.createHmac("sha256", secret).update(payload).digest("hex").slice(0, 8).toUpperCase();
  }

  return {
    // Создаёт код вида: UC300-A1B2-9F8E7D6C
    make(uc) {
      const rnd = crypto.randomBytes(2).toString("hex").toUpperCase();
      const base = `UC${uc}-${rnd}`;
      return `${base}-${sign(base)}`;
    },
    // Проверяет код при вводе в игре и возвращает количество UC (или 0, если подделка)
    check(code) {
      const m = String(code || "").trim().toUpperCase().match(/^(UC(\d+)-[A-F0-9]{4})-([A-F0-9]{8})$/);
      if (!m) return 0;
      if (sign(m[1]) !== m[3]) return 0;
      return parseInt(m[2], 10) || 0;
    }
  };
};
