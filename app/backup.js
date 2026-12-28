import { $, state, escapeText } from './core.js';
import { field, form, modal } from './controls.js';
import { generated } from './payroll.js';
import { request } from './storage.js';
import { normalize } from './accounts.js';

const encode = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(s);
};
const decode = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
const text = new TextEncoder();
const maxBytes=30000000;
// Legacy JSON and decrypted files cross the same boundary. Reject nested metadata
// before handing objects to the serializer, the journal, or application state.
export function checkBackupTree(value,depth=0){
  if(depth>48)throw Error('Слишком много вложенных разделов в копии.');
  if(typeof value==='number'&&!Number.isFinite(value))throw Error('Неверное число в копии.');
  if(value===null||typeof value!=='object')return value;
  for(const key of Object.keys(value)){
    if(key==='__proto__'||key==='__type'||key==='prototype'||key==='constructor')
      throw Error('Недопустимое поле в копии.');
    checkBackupTree(value[key],depth+1);
  }
  return value;
}
async function derive(password, salt) {
  const key = await crypto.subtle.importKey('raw', text.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    key,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function pack(value, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await derive(password, salt),
    text.encode(JSON.stringify(value)),
  );
  return JSON.stringify({
    format: 'balance-v1',
    salt: encode(salt),
    iv: encode(iv),
    data: encode(new Uint8Array(data)),
  });
}
export async function unpack(raw, password) {
  if(typeof raw!=='string'||raw.length>maxBytes)throw Error('Выберите файл копии до 30 МБ.');
  const box = JSON.parse(raw);
  if (box?.format !== 'balance-v1') throw Error('Неизвестный формат копии.');
  try {
    if(typeof box.data!=='string'||box.data.length>maxBytes||box.iv?.length!==16||box.salt?.length!==24)throw Error();
    const iv = decode(box.iv),
      salt = decode(box.salt);
    if (iv.length !== 12 || salt.length !== 16) throw Error();
    const data = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      await derive(password, salt),
      decode(box.data),
    );
    return JSON.parse(new TextDecoder().decode(data));
  } catch {
    throw Error('Неверный пароль или файл повреждён.');
  }
}
export function backup(openForm, restore) {
  const pass = (name, title) =>
    field(title, '<input type="password" maxlength="256" autocomplete="new-password" name="' + name + '">');
  openForm(
    'Защита и копии',
    '<button type="button" class="wide" data-action="historyLog">История изменений и отмена импорта ›</button><p>Копия содержит оба бюджета. Восстановление заменяет данные обоих. База и 30 последних автокопий зашифрованы для текущей учётной записи Windows. Снимок создаётся перед каждым сохранением.</p><div id="snapshots"></div><h2 class="spaced">Перенос на другой компьютер</h2><p>Сохраните файл .balance отдельно от приложения. Без пароля открыть его нельзя.</p>' +
      pass('secret', 'Пароль · от 12 символов') +
      pass('again', 'Повторите пароль') +
      '<button type="button" class="primary wide" id="portable">Сохранить с паролем</button><h2 class="spaced">Восстановление из файла</h2>' +
      field('Копия .balance или прежний JSON', '<input type="file" id="file" accept=".balance,.json">') +
      pass('readPass', 'Пароль для .balance') +
      '<button type="button" class="wide" id="restoreFile">Проверить и восстановить</button><p role="status" id="backupStatus"></p>',
  );
  const status = $('backupStatus'),
    el = (n) => form.elements.namedItem(n);
  const actions=[$('portable'),$('restoreFile')];
  function job(button, fn) {
    button.onclick = async () => {
      const buttons=[...actions,$('rollBack')].filter(Boolean);
      for(const b of buttons)b.disabled=true;
      button.after(status);
      status.textContent = 'Подождите…';
      try {
        await fn();
      } catch (err) {
        status.textContent = err.message;
      } finally {
        for(const b of buttons)b.disabled=false;
        if(status.isConnected&&modal.open)status.scrollIntoView({block:'nearest'});
      }
    };
  }
  function apply(raw) {
    const value = normalize(checkBackupTree(raw));
    status.textContent = '';
    if (
      status.isConnected &&
      confirm(
        'Заменить текущие данные? В копии записей — ' +
          value.records.length +
          ', счетов — ' +
          value.accounts.length +
          '. Текущее состояние сохранится в автокопии.',
      )
    ) {
      modal.close();
      restore(value);
    }
  }
  job($('portable'), async () => {
    const password = el('secret').value;
    if (password.length < 12 || password !== el('again').value)
      throw Error('Нужно не менее 12 символов. Пароли должны совпадать.');
    const snapshot=normalize({...state,records:state.records.filter(r=>!generated(r))});
    const payload = await pack(checkBackupTree(snapshot), password);
    if(text.encode(payload).byteLength>maxBytes)
      throw Error('Размер копии превышает 30 МБ. Файл не сохранён. Локальные данные не изменены.');
    if (!status.isConnected || !modal.open) return;
    const r = await request('export', { payload });
    if(!status.isConnected)return;
    if(r.saved)el('secret').value = el('again').value = '';
    status.textContent = r.saved ? 'Зашифрованная копия сохранена.' : 'Сохранение отменено.';
  });
  job($('restoreFile'), async () => {
    const file = $('file').files[0];
    if (!file || file.size > maxBytes) throw Error('Выберите файл копии до 30 МБ.');
    const password=el('readPass').value;
    const raw = await file.text();
    if(!status.isConnected||!modal.open)return;
    const value = /\.json$/i.test(file.name) ? JSON.parse(raw) : await unpack(raw,password);
    if (modal.open) apply(value);
  });
  request('copies')
    .then(({ names }) => {
      if (!status.isConnected) return;
      $('snapshots').innerHTML = names.length
        ? field(
            'Состояние до сохранения',
            '<select id="snapshot">' +
              names
                .map(
                  (n, i) =>
                    '<option value="' +
                    i +
                    '">' +
                    escapeText(
                      n.replace(/^auto-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d).*/, '$3.$2.$1 · $4:$5:$6'),
                    ) +
                    '</option>',
                )
                .join('') +
              '</select>',
          ) + '<button type="button" id="rollBack" class="wide">Восстановить автокопию</button>'
        : '<p>Автокопий пока нет.</p>';
      if (names.length)
        job($('rollBack'), async () =>
          apply((await request('readCopy', { name: names[Number($('snapshot').value)] })).state),
        );
    })
    .catch((e) => (status.textContent = e.message));
}
