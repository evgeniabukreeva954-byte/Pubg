const TOKEN = "9101967257:AAG2YaIkchBc5SpQIU_hsVOv9QnljiwuZc0";
const ADMIN_ID = "7406645152";
const PAY_INFO = "Сбер +79084643158";
const API = ["https:/", "api.telegram.org", "bot" + TOKEN].join("/");

const ITEMS = {
  "UC_60":    { name: "💎 60 UC",        rub: 10 },
  "UC_300":   { name: "💎 300 UC",       rub: 15 },
  "UC_600":   { name: "💎 600 UC",       rub: 20 },
  "UC_1500":  { name: "💎 1500 UC",      rub: 25 },
  "UC_3000":  { name: "💎 3000 UC",      rub: 30 },
  "AG_1000":  { name: "🪙 1000 AG",      rub: 10 },
  "AG_5000":  { name: "🪙 5000 AG",      rub: 25 },
  "MAT_5":    { name: "🔧 5 Материалов", rub: 15 },
  "MAT_20":   { name: "🔧 20 Материалов",rub: 40 }
};

const RATES = { UC: 10, AG: 200, MAT: 1 };
const userState = new Map();

async function tg(method, body) {
  try {
    const res = await fetch(`${API}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return await res.json();
  } catch (e) {
    console.error("TG API Error:", e.message);
    return null;
  }
}

module.exports = function(cg) {
  let offset = 0;
  console.log("Telegram-бот доната (UC/AG/MAT + своя сумма) запущен!");

  async function poll() {
    while (true) {
      try {
        const data = await tg("getUpdates", { offset, timeout: 30 });
        if (data && data.ok && data.result.length) {
          for (const upd of data.result) {
            offset = upd.update_id + 1;
            await handleUpdate(upd);
          }
        }
      } catch (e) {
        await new Promise(r => setTimeout(r, 3000));
      }
    }
  }

  async function handleUpdate(upd) {
    if (upd.callback_query) {
      const cb = upd.callback_query;
      const chatId = cb.message.chat.id;
      const userId = String(cb.from.id);
      const d = cb.data;
      await tg("answerCallbackQuery", { callback_query_id: cb.id });

      if (d.startsWith("buy_")) {
        const key = d.slice(4);
        const item = ITEMS[key];
        if (!item) return;
        const [type, amount] = key.split("_");
        userState.set(userId, { step: "receipt", type, amount, rub: item.rub, title: item.name });
        await tg("sendMessage", {
          chat_id: chatId,
          text: `🛒 Товар: <b>${item.name}</b>\n💰 К оплате: <b>${item.rub} ₽</b>\n\n💳 <b>Реквизиты:</b>\n<code>${PAY_INFO}</code>\n\n📸 После перевода <b>отправь сюда скриншот чека</b>.`,
          parse_mode: "HTML"
        });
      }

      if (d === "custom_menu") {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "✏️ Выбери, какую валюту хочешь купить на свою сумму:",
          reply_markup: {
            inline_keyboard: [[
              { text: "💎 UC (1₽ = 10 UC)", callback_data: "ctype_UC" },
              { text: "🪙 AG (1₽ = 200 AG)", callback_data: "ctype_AG" },
              { text: "🔧 Материалы (15₽ = 1 шт)", callback_data: "ctype_MAT" }
            ]]
          }
        });
      }

      if (d.startsWith("ctype_")) {
        const type = d.split("_")[1];
        userState.set(userId, { step: "enter_rub", type });
        await tg("sendMessage", {
          chat_id: chatId,
          text: `✍️ Напиши <b>числом</b>, на сколько рублей хочешь купить <b>${type}</b> (минимум 5 ₽):`,
          parse_mode: "HTML"
        });
      }

      if (d.startsWith("ok_") && userId === ADMIN_ID) {
        const [, buyerId, type, amount] = d.split("_");
        const code = cg.make(type, amount);
        await tg("editMessageCaption", {
          chat_id: chatId,
          message_id: cb.message.message_id,
          caption: `${cb.message.caption}\n\n✅ <b>ОДОБРЕНО!</b> Код: <code>${code}</code>`,
          parse_mode: "HTML"
        });
        await tg("sendMessage", {
          chat_id: buyerId,
          text: `🎉 <b>Оплата подтверждена!</b>\n\nТвой промокод на <b>${amount} ${type}</b>:\n<code>${code}</code>\n\nЗайди в игру → <b>ДОНАТ</b> → вставь код и нажми <b>АКТИВИРОВАТЬ</b>!`,
          parse_mode: "HTML"
        });
      }

      if (d.startsWith("no_") && userId === ADMIN_ID) {
        const buyerId = d.split("_")[1];
        await tg("editMessageCaption", {
          chat_id: chatId,
          message_id: cb.message.message_id,
          caption: `${cb.message.caption}\n\n❌ <b>ОТКЛОНЕНО</b>`,
          parse_mode: "HTML"
        });
        await tg("sendMessage", {
          chat_id: buyerId,
          text: "❌ Оплата не подтверждена. Отправь чёткий чек ещё раз."
        });
      }
      return;
    }

    const msg = upd.message;
    if (!msg) return;
    const chatId = msg.chat.id;
    const userId = String(msg.from.id);
    const text = (msg.text || "").trim();

    if (text === "/start") {
      userState.delete(userId);
      const kb = Object.entries(ITEMS).map(([key, item]) => ([{ text: `${item.name} — ${item.rub} ₽`, callback_data: `buy_${key}` }]));
      kb.push([{ text: "✏️ Своя сумма (ввести сколько угодно)", callback_data: "custom_menu" }]);
      await tg("sendMessage", {
        chat_id: chatId,
        text: "👋 Привет! Выбери товар для <b>PUBG 3D ULTRA</b> или укажи свою сумму:",
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: kb }
      });
      return;
    }

    if (text.startsWith("/gen") && userId === ADMIN_ID) {
      const parts = text.split(" ");
      const type = (parts[1] || "UC").toUpperCase();
      const amount = parseInt(parts[2], 10) || 100;
      const code = cg.make(type, amount);
      await tg("sendMessage", {
        chat_id: chatId,
        text: `🎁 Промокод на <b>${amount} ${type}</b>:\n<code>${code}</code>`,
        parse_mode: "HTML"
      });
      return;
    }

    const st = userState.get(userId);

    if (st && st.step === "enter_rub" && text) {
      const rub = parseInt(text.replace(/\D/g, ""), 10);
      if (!rub || rub < 5) {
        await tg("sendMessage", { chat_id: chatId, text: "⚠️ Напиши число от 5 и больше (например: 50)." });
        return;
      }
      const amount = st.type === "MAT" ? Math.max(1, Math.floor(rub / 15)) : rub * RATES[st.type];
      const title = `${amount} ${st.type}`;
      userState.set(userId, { step: "receipt", type: st.type, amount, rub, title });
      await tg("sendMessage", {
        chat_id: chatId,
        text: `🛒 Свой заказ: <b>${title}</b>\n💰 К оплате: <b>${rub} ₽</b>\n\n💳 <b>Реквизиты:</b>\n<code>${PAY_INFO}</code>\n\n📸 Переведи <b>${rub} ₽</b> и отправь сюда <b>скриншот чека</b>.`,
        parse_mode: "HTML"
      });
      return;
    }

    if ((msg.photo || msg.document) && st && st.step === "receipt") {
      userState.delete(userId);
      const uname = msg.from.username ? `@${msg.from.username}` : msg.from.first_name;
      await tg("sendMessage", {
        chat_id: chatId,
        text: "⏳ Чек отправлен на проверку! Жди промокод."
      });
      await tg("copyMessage", {
        chat_id: ADMIN_ID,
        from_chat_id: chatId,
        message_id: msg.message_id,
        caption: `💸 <b>Новый чек!</b>\nИгрок: ${uname} (ID: <code>${userId}</code>)\nТовар: <b>${st.title}</b> (${st.rub} ₽)`,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[
            { text: `✅ Выдать ${st.title}`, callback_data: `ok_${userId}_${st.type}_${st.amount}` },
            { text: "❌ Отклонить", callback_data: `no_${userId}` }
          ]]
        }
      });
    }
  }

  poll();
};
