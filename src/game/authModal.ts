import type { User } from 'firebase/auth';
import { signInWithGoogle } from './firebase';
import { raceSfx } from './soundEffects';

type GoogleAuthModalOptions = {
  initialError?: string;
  onSuccess: (user: User) => void;
  onClose?: () => void;
};

/**
 * Показывает встроенное поверх #game окно входа через Google с нативной HTML-кнопкой.
 * Нативный DOM click гарантирует доверенный жест пользователя для window.open() в Safari/iOS/iframe,
 * когда всплывающее окно блокируется при клике по canvas.
 */
export function showGoogleAuthModal(options: GoogleAuthModalOptions): () => void {
  const host = document.getElementById('game');
  if (!host) {
    options.onClose?.();
    return () => {};
  }

  host.querySelector('.auth-modal-overlay')?.remove();

  const overlay = document.createElement('div');
  overlay.className = 'nick-overlay auth-modal-overlay';

  const card = document.createElement('div');
  card.className = 'nick-card';

  const title = document.createElement('h2');
  title.className = 'nick-title';
  title.textContent = 'ВХОД ЧЕРЕЗ GOOGLE';

  const subtitle = document.createElement('p');
  subtitle.className = 'nick-subtitle';
  subtitle.textContent =
    'Чтобы записывать свои рекорды в общую онлайн-таблицу Топ-3, войди в аккаунт Google.';

  const errorText = document.createElement('p');
  errorText.className = 'nick-error';
  errorText.textContent = options.initialError ?? '';

  const actions = document.createElement('div');
  actions.className = 'nick-actions';

  const loginBtn = document.createElement('button');
  loginBtn.type = 'button';
  loginBtn.className = 'nick-btn nick-btn-primary';
  loginBtn.textContent = 'ОТКРЫТЬ ОКНО GOOGLE';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'nick-btn nick-btn-secondary';
  closeBtn.textContent = 'ЗАКРЫТЬ';

  actions.append(loginBtn, closeBtn);

  const note = document.createElement('p');
  note.className = 'nick-note';
  note.textContent =
    'Если окно всё равно не появляется, разреши всплывающие окна в адресной строке браузера или открой игру в отдельной вкладке.';

  card.append(title, subtitle, errorText, actions, note);
  overlay.appendChild(card);
  host.appendChild(overlay);

  let closed = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onWindowKeyDown);
    overlay.remove();
  };

  const handleClose = () => {
    raceSfx.playUiBack();
    cleanup();
    options.onClose?.();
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
      handleClose();
    }
  };
  window.addEventListener('keydown', onWindowKeyDown);

  loginBtn.addEventListener('mouseenter', () => raceSfx.playUiHover());
  closeBtn.addEventListener('mouseenter', () => raceSfx.playUiHover());

  closeBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    handleClose();
  });

  loginBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    // Запускаем signInWithPopup синхронно внутри нативного DOM click, до любых задержек
    const signInPromise = signInWithGoogle();
    raceSfx.playUiClick();
    loginBtn.disabled = true;
    loginBtn.textContent = 'ОТКРЫТИЕ...';
    errorText.textContent = '';

    void signInPromise.then((result) => {
      if (closed) return;
      loginBtn.disabled = false;
      loginBtn.textContent = 'ОТКРЫТЬ ОКНО GOOGLE';

      if (result.user) {
        raceSfx.playUiConfirm();
        cleanup();
        options.onSuccess(result.user);
        return;
      }

      if (result.cancelled) {
        errorText.textContent = 'Окно входа было закрыто. Нажми кнопку, чтобы попробовать снова.';
        return;
      }

      errorText.textContent =
        result.errorMessage ?? 'Не удалось открыть окно входа Google. Проверь блокировщик всплывающих окон.';
    });
  });

  return cleanup;
}
