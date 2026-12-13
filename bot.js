const TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = String(process.env.ADMIN_ID || "").trim();
const PAY_INFO = process.env.PAY_INFO || "Реквизиты не заданы. Напишите администратору.";
const API = ["https:/", "api.telegram.org", "bot" + TOKEN].join("/");
// Цены в рублях за пакеты UC (совпадают с кнопками в твоей игре)
const PACKS = {
  "60": 50,
  "300": 200,
  "600": 350,
  "1500": 800,
  "3000": 1500
};

const waitingReceipt = new Map(); // userId -> uc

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
  console.log("Telegram-бот доната запущен!");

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
    // 1. Обработка нажатий на кнопки
    if (upd.callback_query) {
      const cb = upd.callback_query;
      const chatId = cb.message.chat.id;
      const userId = String(cb.from.id);
      const d = cb.data;

      // Игрок выбрал пакет UC
      if (d.startsWith("buy_")) {
        const uc = d.split("_")[1];
        const rub = PACKS[uc];
        if (!rub) return;
        waitingReceipt.set(userId, uc);
        await tg("answerCallbackQuery", { callback_query_id: cb.id });
        await tg("sendMessage", {
          chat_id: chatId,
          text: `💎 Пакет: <b>${uc} UC</b>\n💰 К оплате: <b>${rub} ₽</b>\n\n💳 <b>Реквизиты для перевода:</b>\n<code>${PAY_INFO}</code>\n\n📸 После перевода <b>отправь сюда скриншот чека</b> (фото или файл).`,
          parse_mode: "HTML"
        });
      }

      // Админ подтвердил оплату -> выдаём промокод
      if (d.startsWith("ok_") && userId === ADMIN_ID) {
        const [, buyerId, uc] = d.split("_");
        const code = cg.make(uc);
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Код отправлен игроку!" });
        await tg("editMessageCaption", {
          chat_id: chatId,
          message_id: cb.message.message_id,
          caption: `${cb.message.caption}\n\n✅ <b>ОДОБРЕНО!</b> Выдан код: <code>${code}</code>`,
          parse_mode: "HTML"
        });
        await tg("sendMessage", {
          chat_id: buyerId,
          text: `🎉 <b>Оплата подтверждена!</b>\n\nТвой одноразовый промокод на <b>${uc} UC</b>:\n<code>${code}</code>\n\nЗайди в игру → <b>ДОНАТ</b> → вставь код и нажми <b>АКТИВИРОВАТЬ</b>!`,
          parse_mode: "HTML"
        });
      }

      // Админ отклонил чек
      if (d.startsWith("no_") && userId === ADMIN_ID) {
        const buyerId = d.split("_")[1];
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "Отклонено" });
        await tg("editMessageCaption", {
          chat_id: chatId,
          message_id: cb.message.message_id,
          caption: `${cb.message.caption}\n\n❌ <b>ОТКЛОНЕНО</b>`,
          parse_mode: "HTML"
        });
        await tg("sendMessage", {
          chat_id: buyerId,
          text: "❌ Оплата не подтверждена. Если ты перевёл деньги, напиши администратору или отправь чёткий чек ещё раз."
        });
      }
      return;
    }

    // 2. Обработка сообщений и скриншотов чека
    const msg = upd.message;
    if (!msg) return;
    const chatId = msg.chat.id;
    const userId = String(msg.from.id);
    const text = (msg.text || "").trim();

    if (text === "/start") {
      const kb = Object.entries(PACKS).map(([uc, rub]) => ([{ text: `💎 ${uc} UC — ${rub} ₽`, callback_data: `buy_${uc}` }]));
      await tg("sendMessage", {
        chat_id: chatId,
        text: "👋 Привет! Здесь можно купить <b>UC</b> для <b>PUBG 3D ULTRA</b>.\n\nВыбери нужный пакет:",
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: kb }
      });
      return;
    }

    // Команда для админа: /gen 300 (сделать бесплатный код для себя или друга)
    if (text.startsWith("/gen") && userId === ADMIN_ID) {
      const uc = parseInt(text.split(" ")[1], 10) || 60;
      const code = cg.make(uc);
      await tg("sendMessage", {
        chat_id: chatId,
        text: `🎁 Тестовый промокод на <b>${uc} UC</b>:\n<code>${code}</code>`,
        parse_mode: "HTML"
      });
      return;
    }

    // Если игрок прислал фото или документ (скриншот чека)
    if ((msg.photo || msg.document) && waitingReceipt.has(userId)) {
      const uc = waitingReceipt.get(userId);
      waitingReceipt.delete(userId);
      const uname = msg.from.username ? `@${msg.from.username}` : msg.from.first_name;

      await tg("sendMessage", {
        chat_id: chatId,
        text: "⏳ Чек отправлен на проверку! Как только администратор подтвердит перевод, бот сразу пришлёт промокод."
      });

      if (ADMIN_ID) {
        await tg("copyMessage", {
          chat_id: ADMIN_ID,
          from_chat_id: chatId,
          message_id: msg.message_id,
          caption: `💸 <b>Новый чек на проверку!</b>\nИгрок: ${uname} (ID: <code>${userId}</code>)\nХочет купить: <b>${uc} UC</b> (${PACKS[uc]} ₽)`,
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [[
              { text: `✅ Выдать ${uc} UC`, callback_data: `ok_${userId}_${uc}` },
              { text: "❌ Отклонить", callback_data: `no_${userId}` }
            ]]
          }
        });
      }
    }
  }

  poll();
};
          
