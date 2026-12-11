// Тестовый бот для примеров 2 и 3 (Telegram Bot API, декабрь 2026). Отдельный бот, к Обучалке отношения не имеет.
//
// Пример 2. Виджет в сообщении (Bot API 10.4): бот присылает квиз прямо в пузыре сообщения.
//           Виджет по нажатию отправляет боту запрос (widget_query), бот отвечает и записывает результат в виджет.
// Пример 3. Бот, который создаёт ботов (Bot API 9.6, managed bots): кнопка «Создать своего бота»,
//           человек подтверждает создание в Telegram, наш бот получает управление новым ботом.
// Плюс кнопка, которая открывает пример 1 (мини-приложение), если задан MINIAPP_URL.
//
// Запуск на этом компьютере, без сервера (бот сам забирает обновления у Telegram):
//   1) создать файл .env рядом с этим файлом:  BOT_TOKEN=<токен от BotFather>
//                                           MINIAPP_URL=<https-адрес примера 1> (необязательно)
//   2) node bot.mjs
// Остановить: Ctrl+C. Зависимостей нет, нужен Node 18+.

import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// .env читаем сами, чтобы не ставить пакеты
try {
  for (const line of readFileSync(join(here, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch { /* нет .env — берём из окружения */ }

const TOKEN = process.env.BOT_TOKEN;
const MINIAPP_URL = process.env.MINIAPP_URL || '';
if (!TOKEN) { console.error('Нет BOT_TOKEN: создайте .env рядом с bot.mjs'); process.exit(1); }

const WIDGET = readFileSync(join(here, 'widget.html'), 'utf8');
const RESULTS = ['Сон в порядке', 'Сон сбивается', 'Начать стоит со сна'];

// Проверяем лимиты виджета заранее: до 32768 байт и до 4096 байт после сжатия zlib 9
const raw = Buffer.byteLength(WIDGET), packed = deflateSync(WIDGET, { level: 9 }).length;
if (raw > 32768 || packed > 4096) { console.error(`Виджет слишком большой: ${raw} байт, сжатый ${packed}`); process.exit(1); }

async function api(method, body = {}) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!j.ok) throw new Error(`${method}: ${j.error_code} ${j.description}`);
  return j.result;
}

// Клавиатура внизу чата: кнопка создания управляемого бота (доступна только в личном чате)
const KEYBOARD = {
  keyboard: [
    [{ text: 'Квиз в сообщении' }],
    [{ text: 'Создать своего бота', request_managed_bot: { request_id: 1, suggested_name: 'Мой квиз' } }],
  ],
  resize_keyboard: true,
};

async function onStart(chatId) {
  await api('sendMessage', {
    chat_id: chatId,
    text: 'Это тестовый бот с тремя примерами новых возможностей Telegram.\n\n' +
      '1. Мини-приложение: кнопка «Открыть квиз» ниже.\n' +
      '2. Квиз прямо в сообщении: кнопка «Квиз в сообщении».\n' +
      '3. Создать своего бота без BotFather: кнопка «Создать своего бота».',
    reply_markup: KEYBOARD,
  });
  if (MINIAPP_URL) {
    await api('sendMessage', {
      chat_id: chatId, text: 'Пример 1, мини-приложение:',
      reply_markup: { inline_keyboard: [[{ text: 'Открыть квиз', web_app: { url: MINIAPP_URL } }]] },
    });
  }
}

async function sendQuizWidget(chatId) {
  await api('sendWidget', {
    chat_id: chatId,
    html: WIDGET,
    allow_queries: true,         // виджету можно присылать боту запросы
    caption: 'Квиз Анны «Как вы спите?» прямо в сообщении',
  });
}

// Пример 2: запрос из виджета
async function onWidgetQuery(q) {
  const m = /^r:([0-2])$/.exec(q.data || '');
  if (!m) return api('answerWidgetQuery', { widget_query_id: q.id });
  const idx = Number(m[1]);
  await api('answerWidgetQuery', { widget_query_id: q.id, data: String(idx) });
  // Ответ виджету состояние не меняет: результат записываем в сам виджет отдельным методом
  if (q.chat && q.message_id) {
    await api('editMessageWidgetData', { chat_id: q.chat.id, message_id: q.message_id, chat_data: String(idx) });
    await api('sendMessage', { chat_id: q.chat.id, text: `Ваш результат: ${RESULTS[idx]}. В живом продукте здесь будет приглашение к Анне.` });
  }
}

// Пример 3: Telegram сообщил, что человек создал бота под управлением нашего
async function onManagedBotCreated(chatId, bot) {
  // Токен нового бота нам выдаёт Telegram. Нигде его не печатаем и не сохраняем.
  const token = await api('getManagedBotToken', { user_id: bot.id });
  // Показываем, что управляем им: ставим описание от имени нового бота
  await fetch(`https://api.telegram.org/bot${token}/setMyDescription`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ description: 'Квиз эксперта. Бот создан из примера NeuroVia Labs.' }),
  });
  await api('sendMessage', {
    chat_id: chatId,
    text: `Готово: бот @${bot.username} создан, наш бот им управляет и уже поставил ему описание. ` +
      'В живом продукте здесь эксперт сразу получал бы своего бота с квизом, без BotFather и без копирования токена.',
  });
}

async function handle(u) {
  if (u.widget_query) return onWidgetQuery(u.widget_query);
  const msg = u.message;
  if (!msg) return;
  if (msg.managed_bot_created) return onManagedBotCreated(msg.chat.id, msg.managed_bot_created.bot);
  if (msg.chat.type !== 'private') return;
  if (msg.text === 'Квиз в сообщении') return sendQuizWidget(msg.chat.id);
  return onStart(msg.chat.id);
}

async function main() {
  const me = await api('getMe');
  console.log(`Бот @${me.username} запущен. Ctrl+C — остановить.`);
  // Пример 3 требует разрешения управлять ботами (можно и в мини-приложении @BotFather)
  try { await api('setMySettings', { can_manage_bots: true }); }
  catch (e) { console.warn('Не удалось включить управление ботами:', e.message); }
  await api('deleteWebhook');    // забираем обновления сами (getUpdates), веб-хук не нужен
  let offset = 0;
  for (;;) {
    try {
      const updates = await api('getUpdates', {
        offset, timeout: 30,
        allowed_updates: ['message', 'widget_query', 'managed_bot'],
      });
      for (const u of updates) {
        offset = u.update_id + 1;
        try { await handle(u); } catch (e) { console.error('Ошибка обработки:', e.message); }
      }
    } catch (e) {
      console.error('Связь с Telegram:', e.message);
      await new Promise(r => setTimeout(r, 3000));
    }
  }
}

main();
