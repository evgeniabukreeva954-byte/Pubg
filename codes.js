const crypto = require("crypto");

module.exports = function(secret) {
  function sign(payload) {
    return crypto.createHmac("sha256", secret).update(payload).digest("hex").slice(0, 8).toUpperCase();
  }

  return {
    // Создаёт код вида: UC300-A1B2-9F8E7D6C или AG500-A1B2-9F8E7D6C или MAT10-A1B2-9F8E7D6C
    make(type, amount) {
      const t = String(type || "UC").toUpperCase();
      const rnd = crypto.randomBytes(2).toString("hex").toUpperCase();
      const base = `${t}${amount}-${rnd}`;
      return `${base}-${sign(base)}`;
    },
    // Проверяет код и возвращает { type: "UC" | "AG" | "MAT", amount: число }
    check(code) {
      const m = String(code || "").trim().toUpperCase().match(/^((UC|AG|MAT)(\d+)-[A-F0-9]{4})-([A-F0-9]{8})$/);
      if (!m) return null;
      if (sign(m[1]) !== m[4]) return null;
      return { type: m[2], amount: parseInt(m[3], 10) || 0 };
    }
  };
};

