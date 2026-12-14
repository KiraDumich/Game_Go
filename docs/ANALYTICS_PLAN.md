[← На главную (README)](../README.md) · [Плейтесты и UX](PLAYTEST_NOTES.md) · [Производительность](PERFORMANCE_NOTES.md)

# 📊 План телеметрии и аналитики (`ANALYTICS_PLAN`)

> Документ к **ДЗ №5 (Телеметрия в Яндекс Метрике)** — соответствует фактической реализации в `index.html`, `src/analytics.ts`, `src/main.ts` и игровых сценах.

---

## 1. Инструмент и схема подключения

- **Сервис:** Яндекс Метрика · **Счётчик:** `114791823` (`DEFAULT_COUNTER_ID` в `src/analytics.ts`, переопределяется через `VITE_YANDEX_METRIKA_ID` в `.env.example`).
- **Подключение в `index.html`:** стандартный асинхронный скрипт `https://mc.yandex.ru/metrika/tag.js` (`clickmap`, `trackLinks`, `accurateTrackBounce`, `webvisor` + `<noscript>`-пиксель), обёрнутый в `try / catch`.
- **Защита от двойного запуска:** `initYandexMetrika()` в `src/analytics.ts` проверяет, инициализирован ли счётчик в `index.html`, и не дублирует вызов.
- **Отказоустойчивая отправка (`track(event, params)`):**
  - автоматически добавляет `game_version: '1.0.0'`;
  - в режиме разработки (`import.meta.env.DEV`) логирует события в консоль с префиксом `[analytics]`;
  - проверяет `typeof window.ym === 'function'` и оборачивает `ym(COUNTER_ID, 'reachGoal', event, data)` в `try / catch`, поэтому блокировщики рекламы и сбои сети не влияют на игру.

---

## 2. Карта событий (`reachGoal`)

| № | JS-цель (событие) | Триггер отправки | Передаваемые параметры | Файл вызова |
|---|---|---|---|---|
| 1 | `nickname_saved` | Сохранение или смена никнейма | `device`, `is_rename`, `game_version` | `src/game/MenuScene.ts` |
| 2 | `car_selected` | Подтверждение выбора машины в гараже | `car_id`, `car_name`, `changed`, `action`, `device`, `game_version` | `src/game/ShopScene.ts` |
| 3 | `race_start` | Старт заезда после отсчёта `3–2–1–GO!` | `level`, `car_id`, `device`, `game_version` | `src/game/GameScene.ts` |
| 4 | `nitro_used` | Активация ускорения нитро | `level`, `phase`, `device`, `game_version` | `src/game/GameScene.ts` |
| 5 | `phase_2_reached` | Вход в вечернюю Фазу 2 на середине трассы | `level`, `lives_left`, `device`, `game_version` | `src/game/GameScene.ts` |
| 6 | `level_finish` | Пересечение финишной черты | `level`, `time_sec`, `lives_left`, `car_id`, `device`, `game_version` | `src/game/GameScene.ts` |
| 7 | `game_over` | Потеря всех 3 жизней | `level`, `phase`, `progress_pct`, `obstacle`, `device`, `game_version` | `src/game/GameScene.ts` |
| 8 | `restart` | Повторный запуск уровня (`R` или кнопка) | `from` (`pause` \| `win` \| `gameover`), `level`, `device`, `game_version` | `src/game/GameScene.ts` |

> Во всех событиях `device` принимает значение `'mobile'` или `'desktop'`, а `obstacle` в `game_over` — `'cone'`, `'car'` или `'roadworks'`.

---

## 3. На какие вопросы отвечает телеметрия

| Вопрос о продукте и балансе | Какие события и параметры анализируем |
|---|---|
| **Где игроки «отваливаются» и какой уровень самый сложный?** | Воронка `race_start` → `phase_2_reached` → `level_finish` vs `game_over` по полю `level` + медианный `progress_pct` при аварии. |
| **Что чаще всего приводит к аварии?** | Распределение `obstacle` (`cone` / `car` / `roadworks`) в событии `game_over`. |
| **Пользуются ли игроки нитро и какие машины популярнее?** | Частота `nitro_used` по `level` и `phase`; распределение `car_id` / `car_name` в `car_selected` и `race_start`. |
| **Насколько игра вовлекает в повторные попытки?** | Частота `restart` с разбивкой по `from` (повтор после поражения vs попытка побить рекорд после победы). |
| **Насколько удобно мобильное управление по сравнению с ПК?** | Сравнение доходимости (`level_finish / race_start`) и среднего `time_sec` в разрезе `device: 'mobile'` vs `'desktop'`. |

---

## 4. Как проверить телеметрию вручную

1. **Локально (`npm run dev`):**
   - Откройте **DevTools → Console** и пройдите сценарий: ввод ника → выбор машины → старт заезда → нитро → финиш или авария → рестарт.
   - Убедитесь, что появляются логи `[analytics] <event> { ... game_version: "1.0.0" }`.
2. **На опубликованной версии (GitHub Pages):**
   - Откройте [`https://kiradumich.github.io/Game_Go/?_ym_debug=1`](https://kiradumich.github.io/Game_Go/?_ym_debug=1) (при отключённом блокировщике рекламы).
   - В консоли проверьте, что счётчик `114791823` загружен и фиксирует вызовы `reachGoal` с параметрами.
   - В кабинете Яндекс Метрики (**Цели → JavaScript-событие**) добавьте одноимённые идентификаторы всех 8 целей для построения отчётов и конверсий.
