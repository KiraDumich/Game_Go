import { DEFAULT_NICKNAME, MAX_NICKNAME_LENGTH, sanitizeNickname } from './leaderboard';

type NicknameModalOptions = {
  initialValue: string;
  allowCancel: boolean;
  onSubmit: (nickname: string) => void;
  onCancel?: () => void;
  onSkip?: () => void;
};

/**
 * Показывает встроенную поверх холста #game форму ввода ника (до 10 символов).
 * Использование нативного <input> обеспечивает корректную работу русской и английской раскладок.
 */
export function showNicknameModal(options: NicknameModalOptions): () => void {
  const host = document.getElementById('game');
  if (!host) {
    options.onSubmit(sanitizeNickname(options.initialValue) || DEFAULT_NICKNAME);
    return () => {};
  }

  // Удаляем предыдущую форму, если она вдруг осталась открытой
  host.querySelector('.nick-overlay')?.remove();

  const overlay = document.createElement('div');
  overlay.className = 'nick-overlay';

  const card = document.createElement('form');
  card.className = 'nick-card';
  card.noValidate = true;

  const title = document.createElement('h2');
  title.className = 'nick-title';
  title.textContent = options.allowCancel ? 'СМЕНА НИКА' : 'ДОБРО ПОЖАЛОВАТЬ';

  const subtitle = document.createElement('p');
  subtitle.className = 'nick-subtitle';
  subtitle.textContent = options.allowCancel
    ? `Введи новый ник для таблицы рекордов (до ${MAX_NICKNAME_LENGTH} символов)`
    : `Введи ник для таблицы рекордов (до ${MAX_NICKNAME_LENGTH} символов) или пропусти шаг`;

  const fieldRow = document.createElement('div');
  fieldRow.className = 'nick-field-row';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'nick-input';
  input.maxLength = MAX_NICKNAME_LENGTH;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.placeholder = 'Например: Кира';
  input.value = sanitizeNickname(options.initialValue);
  input.setAttribute('aria-label', 'Ник игрока');

  const counter = document.createElement('span');
  counter.className = 'nick-counter';

  const errorText = document.createElement('p');
  errorText.className = 'nick-error';

  const updateCounter = () => {
    if (input.value.length > MAX_NICKNAME_LENGTH) {
      input.value = input.value.slice(0, MAX_NICKNAME_LENGTH);
    }
    counter.textContent = `${input.value.length} / ${MAX_NICKNAME_LENGTH}`;
    errorText.textContent = '';
  };
  updateCounter();

  const actions = document.createElement('div');
  actions.className = 'nick-actions';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'nick-btn nick-btn-primary';
  submitBtn.textContent = options.allowCancel ? 'СОХРАНИТЬ' : 'ВОЙТИ В ИГРУ';
  actions.appendChild(submitBtn);

  const secondaryBtn = document.createElement('button');
  secondaryBtn.type = 'button';
  secondaryBtn.className = 'nick-btn nick-btn-secondary';
  secondaryBtn.textContent = options.allowCancel ? 'ОТМЕНА' : 'ПРОПУСТИТЬ';
  actions.appendChild(secondaryBtn);

  const note = document.createElement('p');
  note.className = 'nick-note';
  note.textContent = options.allowCancel
    ? 'В таблице рекордов хранятся только первые 3 места на каждом уровне'
    : `Без ника ты войдёшь как «${DEFAULT_NICKNAME}» — сменить его можно в меню в любой момент`;

  fieldRow.append(input, counter);
  card.append(title, subtitle, fieldRow, errorText, actions, note);
  overlay.appendChild(card);
  host.appendChild(overlay);

  const cleanup = () => {
    window.removeEventListener('keydown', onWindowKeyDown);
    overlay.remove();
  };

  const handleSecondary = () => {
    cleanup();
    if (options.allowCancel) {
      options.onCancel?.();
    } else if (options.onSkip) {
      options.onSkip();
    } else {
      options.onSubmit(DEFAULT_NICKNAME);
    }
  };

  const stopLeak = (event: Event) => {
    event.stopPropagation();
  };
  for (const eventName of [
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'touchstart',
    'touchend',
    'click',
    'keydown',
    'keyup',
  ]) {
    overlay.addEventListener(eventName, stopLeak);
  }

  const onWindowKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handleSecondary();
    }
  };

  input.addEventListener('input', updateCounter);
  secondaryBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    handleSecondary();
  });
  window.addEventListener('keydown', onWindowKeyDown);

  card.addEventListener('submit', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const clean = sanitizeNickname(input.value);
    if (clean.length === 0) {
      errorText.textContent = `Введи ник от 1 до ${MAX_NICKNAME_LENGTH} символов или нажми «Пропустить»`;
      input.focus();
      return;
    }
    cleanup();
    options.onSubmit(clean);
  });

  // Фокус и выделение текста после вставки в DOM
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });

  return cleanup;
}
